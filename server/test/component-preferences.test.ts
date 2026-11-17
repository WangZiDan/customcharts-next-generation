import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentPreferencesKey, parseComponentPreferences, readComponentPreferences, updateComponentPreference } from '../../web/src/editor/component-preferences.ts';
import { COMPONENT_TYPES } from '../../web/src/editor/component-library.ts';

test('component preferences sanitize malformed/oversize storage, allowlist types and bound/dedupe recents', () => {
  for (const raw of [null, '{', 'null', '[]', '"x"', 'x'.repeat(16385)]) assert.deepEqual(parseComponentPreferences(raw),{favorites:[],recent:[]});
  assert.deepEqual(parseComponentPreferences(JSON.stringify({favorites:['card','card','__proto__',{},null,'table'], recent:['line','line','fake']})),{favorites:['card','table'],recent:['line']});
  assert.equal(parseComponentPreferences(JSON.stringify({recent:COMPONENT_TYPES})).recent.length,12);
  assert.notEqual(componentPreferencesKey('a:b'),componentPreferencesKey('a%3Ab'));
});
test('preferences isolate accounts, contain only component types and survive denied storage without breaking insertion', () => {
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const data=new Map<string,string>();
  try {
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)}});
    updateComponentPreference('alice','favorite','card');
    updateComponentPreference('alice','insert','table');
    updateComponentPreference('alice','insert','line');
    updateComponentPreference('alice','insert','table');
    assert.deepEqual(readComponentPreferences('alice'),{favorites:['card'],recent:['table','line']});
    assert.deepEqual(readComponentPreferences('bob'),{favorites:[],recent:[]});
    assert.deepEqual(readComponentPreferences(undefined),{favorites:[],recent:[]});
    updateComponentPreference('bob','favorite','line');
    updateComponentPreference('alice','favorite','card');
    assert.deepEqual(readComponentPreferences('alice').favorites,[]);
    assert.deepEqual(readComponentPreferences('bob').favorites,['line']);
    const before=JSON.stringify([...data]);
    updateComponentPreference(undefined,'insert','card'); updateComponentPreference('alice','insert','unknown');
    assert.equal(JSON.stringify([...data]),before);
    assert.deepEqual(Object.keys(JSON.parse(data.get(componentPreferencesKey('alice'))!)),['favorites','recent']);
    Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('denied');}});
    assert.deepEqual(readComponentPreferences('alice'),{favorites:[],recent:[]});
    assert.doesNotThrow(()=>updateComponentPreference('alice','insert','card'));
    assert.deepEqual(readComponentPreferences('alice').recent,['card']);
    updateComponentPreference('alice','favorite','line');
    updateComponentPreference('alice','favorite','line');
    assert.deepEqual(readComponentPreferences('alice').favorites,[]);
    assert.deepEqual(readComponentPreferences('bob').recent,[]);
  } finally { if(descriptor) Object.defineProperty(globalThis,'localStorage',descriptor); else Reflect.deleteProperty(globalThis,'localStorage'); }
});
