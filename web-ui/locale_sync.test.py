import contextlib
import io
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from locale_sync import Catalogs, read, write


class TranslationSyncTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / 'locales').mkdir()
        self.source = {'ready': 'Готово', 'timer': '<b>{0}</b> сек.', 'new': 'Старт'}
        self.catalog('ru', self.source)
        self.catalog('en', {'ready': 'Ready', 'timer': '<b>{0}</b> sec.', 'new': 'Start'})
        self.catalog('ja', {'ready': '完了', 'timer': '<b>{0}</b> 秒'})
        Catalogs(self.root).baseline()

    def catalog(self, lang, messages):
        write(self.root / 'locales' / f'{lang}.json', {'preview': lang == 'ja', 'messages': messages})

    def test_baseline_and_delta(self):
        with self.assertRaisesRegex(ValueError, 'already exists'):
            Catalogs(self.root).baseline()
        self.assertEqual(Catalogs(self.root).export('ja')['strings'], {'new': 'Старт'})
        self.source['timer'] = '<b>{0}</b> секунд'
        self.catalog('ru', self.source)
        c = Catalogs(self.root)
        self.assertEqual(c.statuses('ja'), {'ready': 'current', 'timer': 'stale', 'new': 'missing'})
        batch = c.export('ja', limit=1)
        self.assertEqual(batch['strings'], {'timer': self.source['timer']})
        self.assertEqual(c.export('ja', prefix='new')['strings'], {'new': 'Старт'})
        with self.assertRaisesRegex(ValueError, 'placeholders'):
            c.import_batch(batch, {'timer': '<b>{1}</b> 秒'})
        with self.assertRaisesRegex(ValueError, 'markup'):
            c.import_batch(batch, {'timer': '<i>{0}</i> 秒'})
        self.assertEqual(c.import_batch(batch, {'timer': '<b>{0}</b> 秒'}), 1)
        self.assertEqual(Catalogs(self.root).export('ja')['strings'], {'new': 'Старт'})
        with self.assertRaisesRegex(ValueError, 'target changed'):
            Catalogs(self.root).import_batch(batch, {'timer': '<b>{0}</b> 秒'})

    def test_source_and_target_conflicts_do_not_write(self):
        c = Catalogs(self.root)
        batch = c.export('ja')
        self.source['new'] = 'Запуск'
        self.catalog('ru', self.source)
        with self.assertRaisesRegex(ValueError, 'Russian source changed'):
            Catalogs(self.root).import_batch(batch, {'new': '開始'})
        c = Catalogs(self.root)
        batch = c.export('ja')
        self.catalog('ja', {**c.data['ja']['messages'], 'new': '手動で追加'})
        with self.assertRaisesRegex(ValueError, 'target changed'):
            Catalogs(self.root).import_batch(batch, {'new': '開始'})
        self.assertEqual(read(c.paths['ja'])['messages']['new'], '手動で追加')

    def test_only_release_languages_gate_check(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(Catalogs(self.root).report(check=True), 0)
            self.source['ready'] = 'Выполнено'
            self.catalog('ru', self.source)
            c = Catalogs(self.root)
            self.assertEqual(c.report(check=True), 1)
            c.record('en', ['ready'])  # Human reviewed the existing English wording.
            self.assertEqual(c.report(check=True), 0)


if __name__ == '__main__':
    unittest.main()
