import {test} from 'node:test';
import assert from 'node:assert/strict';
import {layerMask, layersMask, maskLayer, maskLayers} from '../src/lib/pointer.ts';

// A layer added as id 5 and moved to the third place: the firmware reads the mask by place (index).
const layers = [{id: 0}, {id: 1}, {id: 5}, {id: 2}, {id: 3}, {id: 4}];

test('scroll layer: the mask counts layers by place, not id', () => {
  assert.equal(layerMask(5, layers), 1 << 2);
  assert.equal(maskLayer(1 << 2, layers), 5);
  assert.equal(layerMask(2, layers), 1 << 3);
  assert.equal(maskLayer(layerMask(4, layers), layers), 4);
});

test('scroll layer: none is a bit past every layer', () => {
  const none = layerMask(undefined, layers);
  assert.notEqual(none, 0); // 0 would mean every layer
  assert.equal(maskLayer(none, layers), undefined);
  assert.equal(maskLayer(0x80, layers), undefined); // the firmware's default (layer 7, not in the list)
});

test('scroll layers: several, by place; none is still a bit past every layer', () => {
  assert.equal(layersMask([5, 0], layers), (1 << 2) | 1);
  assert.deepEqual(maskLayers((1 << 2) | 1, layers), [0, 5]);
  assert.deepEqual(maskLayers(0x80 | (1 << 3), layers), [2]); // bit 7 is past the list
  assert.equal(layersMask([], layers), layerMask(undefined, layers));
  assert.deepEqual(maskLayers(layersMask([], layers), layers), []);
});
