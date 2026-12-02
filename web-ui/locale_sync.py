#!/usr/bin/env python3
"""Track Russian source revisions and exchange small offline translation batches."""
import argparse
from collections import Counter
import hashlib
import json
import re
from pathlib import Path
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parent


def digest(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def unique_object(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f'Duplicate JSON key: {key}')
        obj[key] = value
    return obj


def read(path):
    return json.loads(path.read_text(encoding='utf-8'), object_pairs_hook=unique_object)


def write(path, data):
    payload = json.dumps(data, ensure_ascii=False, indent=2) + '\n'
    with NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as tmp:
        tmp.write(payload)
    staged = Path(tmp.name)
    staged.chmod(path.stat().st_mode & 0o777 if path.exists() else 0o644)
    staged.replace(path)


def validate(source, text):
    if not isinstance(text, str) or bool(text.strip()) != bool(source.strip()):
        raise ValueError('unexpected empty or non-string translation')
    if '\ufffd' in text or text.count('\n') != source.count('\n'):
        raise ValueError('invalid character or line break count')
    for pattern, label in ((r'\{\d+\}', 'placeholders'), (r'<!--.*?-->|</?[A-Za-z][^>]*>', 'markup')):
        original, translated = re.findall(pattern, source), re.findall(pattern, text)
        if (Counter(original) != Counter(translated) if label == 'placeholders' else original != translated):
            raise ValueError(f'changed {label}')
    for pattern in (r'^\s*', r'\s*$'):
        if re.search(pattern, source)[0] != re.search(pattern, text)[0]:
            raise ValueError('changed boundary whitespace')


class Catalogs:
    def __init__(self, root):
        self.paths = {p.stem: p for p in sorted((root / 'locales').glob('*.json'))}
        self.data = {code: read(p) for code, p in self.paths.items()}
        self.source = self.data['ru']['messages']
        self.targets = [code for code in self.data if code != 'ru']
        self.revision_file = root / 'locale-source-revisions.json'
        self.revisions = read(self.revision_file) if self.revision_file.exists() else None
        self.current = {key: digest(text) for key, text in self.source.items()}

    def baseline(self):
        if self.revisions is not None:
            raise ValueError('Baseline already exists; use mark for reviewed strings')
        self.revisions = {
            code: {key: sig for key, sig in self.current.items() if key in self.data[code]['messages']}
            for code in self.targets
        }
        write(self.revision_file, self.revisions)

    def statuses(self, code):
        messages = self.data[code]['messages']
        marks = self.revisions.get(code, {})
        return {
            key: ('missing' if key not in messages else 'untracked' if key not in marks
                  else 'stale' if marks[key] != revision else 'current')
            for key, revision in self.current.items()
        }

    def export(self, code, limit=None, prefix=''):
        keys = [k for k, state in self.statuses(code).items() if state != 'current' and k.startswith(prefix)][:limit]
        messages = self.data[code]['messages']
        return {'language': code, 'strings': {k: self.source[k] for k in keys},
                'previous': {k: digest(messages[k]) for k in keys if k in messages}}

    def import_batch(self, batch, translations):
        code, source, previous = batch['language'], batch['strings'], batch['previous']
        if code not in self.targets or not isinstance(source, dict) or not isinstance(previous, dict):
            raise ValueError('Invalid batch')
        if not isinstance(translations, dict) or translations.keys() != source.keys() or previous.keys() - source.keys():
            raise ValueError('Response keys must match the exported batch exactly')
        messages = self.data[code]['messages']
        statuses = self.statuses(code)
        for key, text in translations.items():
            if key not in self.source or self.source[key] != source[key]:
                raise ValueError(f'{key}: Russian source changed since export')
            if statuses[key] == 'current' or previous.get(key) != (digest(messages[key]) if key in messages else None):
                raise ValueError(f'{key}: target changed since export')
            try:
                validate(source[key], text)
            except ValueError as error:
                raise ValueError(f'{key}: {error}') from error
        if translations:
            messages.update(translations)
            write(self.paths[code], self.data[code])
            self.record(code, translations)
        return len(translations)

    def record(self, code, keys):
        marks = self.revisions.setdefault(code, {})
        marks.update({key: self.current[key] for key in keys})
        self.revisions[code] = {key: marks[key] for key in sorted(marks)}
        write(self.revision_file, self.revisions)

    def report(self, check):
        failed = False
        for code in self.targets:
            states = self.statuses(code)
            counts = Counter(states.values())
            extra = self.data[code]['messages'].keys() - self.source.keys()
            print(f'{code}: ' + ', '.join(f'{s}={counts[s]}' for s in ('current', 'missing', 'stale', 'untracked'))
                  + f', obsolete={len(extra)}')
            if check and not self.data[code]['preview']:
                pending = [key for key, state in states.items() if state != 'current'] + sorted(extra)
                if pending:
                    print('  Review: ' + ', '.join(pending[:20]))
                    failed = True
        return int(failed)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    for name in ('baseline', 'status', 'check'):
        commands.add_parser(name)
    export = commands.add_parser('export')
    export.add_argument('language')
    export.add_argument('batch', type=Path)
    export.add_argument('--limit', type=int)
    export.add_argument('--prefix', default='')
    imp = commands.add_parser('import')
    imp.add_argument('batch', type=Path)
    imp.add_argument('response', type=Path)
    mark = commands.add_parser('mark')
    mark.add_argument('language')
    mark.add_argument('keys', nargs='+')
    args = parser.parse_args()
    try:
        c = Catalogs(ROOT)
        if args.command == 'baseline':
            c.baseline()
            return 0
        if c.revisions is None:
            raise ValueError('Missing source revision baseline')
        if hasattr(args, 'language') and args.language not in c.targets:
            raise ValueError(f'Unknown target language: {args.language}')
        if args.command == 'export':
            if args.limit is not None and args.limit < 1:
                raise ValueError('--limit must be positive')
            if args.batch.exists():
                raise ValueError('Batch path already exists')
            batch = c.export(args.language, args.limit, args.prefix)
            write(args.batch, batch)
            print(f'Exported {len(batch["strings"])} strings')
        elif args.command == 'import':
            print(f'Imported {c.import_batch(read(args.batch), read(args.response))} strings')
        elif args.command == 'mark':
            for key in args.keys:
                validate(c.source[key], c.data[args.language]['messages'][key])
            c.record(args.language, args.keys)
        else:
            return c.report(args.command == 'check')
        return 0
    except (OSError, TypeError, KeyError, ValueError) as error:
        parser.exit(1, f'{error}\n')


if __name__ == '__main__':
    raise SystemExit(main())
