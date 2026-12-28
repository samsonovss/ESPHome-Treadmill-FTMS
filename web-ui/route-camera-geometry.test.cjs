const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {runInNewContext} = require('node:vm');
const source = readFileSync(require('node:path').join(__dirname, 'generated/index.html'), 'utf8');
const start = source.indexOf('function followAnchorGeometry(');
const end = source.indexOf('function adaptiveAnchor(', start);
assert.ok(start >= 0 && end > start);
const anchor = runInNewContext(source.slice(start, end) + ';followAnchorGeometry');
test('adaptive camera leaves room ahead of the runner in all cardinal directions', () => {
  const size = {x: 1024, y: 680};
  const center = anchor(size, 140, {x: 0,y: 0}, []);
  assert.ok(anchor(size,140,{x:1,y:0},[]).x < center.x);
  assert.ok(anchor(size,140,{x:-1,y:0},[]).x > center.x);
  assert.ok(anchor(size,140,{x:0,y:-1},[]).y > center.y);
  assert.ok(anchor(size,140,{x:0,y:1},[]).y < center.y);
});
test('adaptive camera keeps its marker clear of the HUD controls', () => {
  const size = {x: 1133,y: 744}, direction = {x:0,y:-1};
  const p = anchor(size,140,direction,[]);
  const block = {left:p.x-35,right:p.x+35,top:p.y-35,bottom:p.y+35};
  const q = anchor(size,140,direction,[block]);
  assert.ok(q.x < block.left || q.x > block.right || q.y < block.top || q.y > block.bottom);
  assert.ok(q.x > 0 && q.y > 140 && q.x < size.x && q.y < size.y);
});
