import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = { window: {} };
vm.runInNewContext(readFileSync(new URL('../assets/js/oc-gallery.js', import.meta.url), 'utf8'), context);
const oc = context.window.PVOC;
const art = () => ({classList:{add(){}},style:{setProperty(k,v){this[k]=v}}});

test('OC presentation is bounded, external CSS is ignored, legacy portraits keep cover',()=>{
  const el=art();
  oc.paint(el);
  assert.equal(el.style['--oc-fit'],'cover');
  oc.paint(el,{c1:'url(https://example.org)',zoom:10000,y:-900,x:'3px'});
  assert.equal(el.style['--oc-fit'],'contain');
  assert.ok(!el.style.background.includes('url'));
  assert.equal(el.style['--oc-place'],'translate(0%,-100%) scale(3)');
  oc.paint(el,{mode:'none'});
  assert.equal(el.style.background,'transparent');
  assert.equal(el.style['--oc-strength'],0);
});

test('six deterministic looks survive JSON save and restore',()=>{
  const looks=new Set();
  for(let seed=0;seed<6;seed++){
    const m=oc.normalize({seed,h:303,bright:true});
    oc.generate(m);
    const a=art(),b=art();
    oc.paint(a,m);
    oc.paint(b,JSON.parse(JSON.stringify(m)));
    assert.equal(a.style.background,b.style.background);
    assert.equal(a.style['--oc-pattern'],b.style['--oc-pattern']);
    looks.add(b.style['--oc-pattern']);
  }
  assert.equal(looks.size,6);
});
