import {test} from 'node:test';
import assert from 'node:assert/strict';
import {datasetTabTarget} from '../../web/src/pages/dataset-tabs.ts';
test('dataset tabs wrap horizontal arrows and implement Home/End',()=>{
 assert.equal(datasetTabTarget('ArrowRight',0,3),1);
 assert.equal(datasetTabTarget('ArrowRight',2,3),0);
 assert.equal(datasetTabTarget('ArrowLeft',0,3),2);
 assert.equal(datasetTabTarget('ArrowLeft',2,3),1);
 assert.equal(datasetTabTarget('Home',2,3),0);
 assert.equal(datasetTabTarget('End',0,3),2);
 assert.equal(datasetTabTarget('ArrowRight',0,1),0);
});
test('dataset tabs leave native activation, Tab and unrelated keys alone',()=>{
 for(const key of ['Tab','Enter',' ','ArrowDown','ArrowUp','Escape','a']) assert.equal(datasetTabTarget(key,0,3),null);
 assert.equal(datasetTabTarget('End',0,0),null);
 assert.equal(datasetTabTarget('Home',-1,3),null);
});
