import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useEffect,useRef,useState} from 'react';
import {JSDOM} from 'jsdom';
import {listenForResearchZoom} from '../lib/researchDocumentZoom';
import {useDocumentZoomAnchor} from '../components/useDocumentZoomAnchor';

test('zoom retention applies delayed layout corrections and yields immediately to real wheel navigation',async()=>{
 const dom=new JSDOM('',{url:'https://context-reader.com',pretendToBeVisual:true});
 Object.assign(globalThis,{React,window:dom.window,document:dom.window.document,MutationObserver:dom.window.MutationObserver,requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window)});
 let observerCallback=()=>{};
 globalThis.ResizeObserver=class {constructor(callback:()=>void){observerCallback=callback;}observe(){}unobserve(){}disconnect(){}} as unknown as typeof ResizeObserver;
 const {render,fireEvent,waitFor,cleanup}=await import('@testing-library/react');
 let late=0;let host:HTMLElement;
 const rect=(top:number,height:number)=>({left:0,right:600,top,bottom:top+height,width:600,height} as DOMRect);
 function Harness(){const root=useRef<HTMLDivElement>(null),scroll=useRef<HTMLDivElement>(null);const [scale,setScale]=useState(1);const capture=useDocumentZoomAnchor(root,scroll,'paper');useEffect(()=>{
   return listenForResearchZoom(scroll.current!, (factor,point)=>{
    capture(point);setScale(v=>v*factor);
   });
  },[capture]);
  return <div ref={node=>{if(node){host=node;node.style.overflowY='auto';Object.defineProperties(node,{scrollHeight:{value:5000,configurable:true},clientHeight:{value:800,configurable:true}});if(!node.scrollTop)node.scrollTop=1000;}}}><div ref={node=>{root.current=node;if(node)node.getBoundingClientRect=()=>rect(-100,5000);}}><button data-document-toolbar onClick={()=>{capture();setScale(v=>v+.5);}}>zoom</button><div ref={node=>{scroll.current=node;if(node)node.getBoundingClientRect=()=>rect(-100,5000);}}><section style={{height:1000*scale}} ref={node=>{if(node)node.getBoundingClientRect=()=>rect(1200*scale+late-host.scrollTop,1000*scale);}}><div data-document-page="3"/></section></div></div></div>;}
 try{
  const view=render(<Harness/>);const before=host!.scrollTop;fireEvent.click(view.getByText('zoom'));
  await waitFor(()=>assert.ok(host!.scrollTop>before));
  const retained=host!.scrollTop;late=80;observerCallback();await waitFor(()=>assert.ok(host!.scrollTop>=retained+79));
  const paper=view.container.querySelector('section')!;
  const y=510;
  const pageFraction=(y-paper.getBoundingClientRect().top)/paper.getBoundingClientRect().height;
  for(let step=0;step<3;step++){
   assert.equal(fireEvent.wheel(paper,{ctrlKey:true,cancelable:true,clientX:100,clientY:y,deltaY:-10}),false);
   await waitFor(()=>assert.ok(Math.abs(paper.getBoundingClientRect().top+pageFraction*paper.getBoundingClientRect().height-y)<1));
  }
  fireEvent.wheel(dom.window);host!.scrollTop+=50;const manual=host!.scrollTop;late+=80;observerCallback();await new Promise(resolve=>setTimeout(resolve,40));assert.equal(host!.scrollTop,manual);
 }finally{cleanup();dom.window.close();}
});


test('pixel-mode pinch follows the browser magnification ratio',()=>{
 const dom=new JSDOM('<main></main>');
 const win=dom.window, host=win.document.querySelector('main')!;
 let scale=1;
 const stop=listenForResearchZoom(host,(factor)=>{scale*=factor;});
 try {
  for(let i=0;i<4;i++){
   const event=new win.WheelEvent('wheel',{ctrlKey:true,deltaY:-100*Math.log(1.5)/4,cancelable:true});
   assert.equal(host.dispatchEvent(event),false);
  }
  assert.ok(Math.abs(scale-1.5)<1e-8);
 } finally {stop();win.close();}
});

test('desktop Safari magnifies once and releases ordinary scrolling at gesture end or blur',()=>{
 const dom=new JSDOM('<main></main>');
 const win=dom.window, host=win.document.querySelector('main')!;
 Object.defineProperty(win,'matchMedia',{value:()=>({matches:true})});
 const factors:number[]=[];
 const stop=listenForResearchZoom(host,(factor)=>factors.push(factor));
 const gesture=(name:string,scale:number,target:EventTarget=host)=>{
  const event=new win.MouseEvent(name,{bubbles:true,cancelable:true,clientX:90,clientY:250});
  return target.dispatchEvent(Object.assign(event,{scale}));
 };
 const wheel=()=>host.dispatchEvent(new win.WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:50}));
 try {
  assert.equal(wheel(),true);
  assert.equal(gesture('gesturestart',1),false);
  assert.equal(gesture('gesturechange',1.5),false);
  assert.equal(wheel(),false);
  assert.equal(gesture('gestureend',1.2,win),false);
  assert.ok(Math.abs(factors.reduce((a,b)=>a*b,1)-1.2)<1e-8);
  assert.equal(wheel(),true);
  gesture('gesturestart',1);
  win.dispatchEvent(new win.Event('blur'));
  assert.equal(wheel(),true);
 } finally {stop();win.close();}
});
