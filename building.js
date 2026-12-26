"use strict";
// Orthographic model in campus coordinates. Project the facades onto the canvas
// each frame so window reveals, roof planes and the tower keep their depth.
function buildingFive(){
 const canvas=element("canvas","building-five");
 canvas.width=1080;canvas.height=600;
 canvas.setAttribute("role","img");
 canvas.setAttribute("aria-label","Корпус № 5 БГУИР, стилизованная объёмная модель");
 const c=canvas.getContext("2d"),logo=new Image();
 logo.src="./figures/bsuir.svg";
 const still=matchMedia("(prefers-reduced-motion: reduce)");
 let last=0,angle=.4,visible=true;
 const observer=new IntersectionObserver(([e])=>visible=e.isIntersecting);
 observer.observe(canvas);
 const dark=()=>document.documentElement.dataset.theme==="dark";
 function frame(t){
   if(!canvas.isConnected){observer.disconnect();return}
   requestAnimationFrame(frame);
   const frozen=still.matches||document.documentElement.classList.contains("camp-still");
   if(!visible||t-last<(frozen?550:44))return;
   last=t;
   angle=.42+(frozen?0:.145*Math.sin(t/4300));
   const a=Math.sin(angle),b=Math.cos(angle),k=.29;
   const point=(x,y,z)=>[x*b+z*a,(z*b-x*a)*k-y];
   c.setTransform(2,0,0,2,528,414);
   c.clearRect(-270,-220,550,340);
   function poly(color,...pts){
    c.fillStyle=color;c.beginPath();for(const p of pts)c.lineTo(...point(...p));c.closePath();c.fill();
   }
   function block(x,y,z,w,h,d,front,side="#8ba9ce",roof="#fcfeff"){
    poly(side,[x,y,z],[x,y+h,z],[x,y+h,z-d],[x,y,z-d]);
    poly(front,[x,y,z],[x+w,y,z],[x+w,y+h,z],[x,y+h,z]);
    poly(roof,[x,y+h,z],[x+w,y+h,z],[x+w,y+h,z-d],[x,y+h,z-d]);
   }
   function glass(i,j){
    return dark()?(i*3+j)%7<2?"#ffe09e":"#20385c":["#5d97c7","#467eb6","#75afdb","#396899"][(i+j*3)%4]
   }
   function wing(x,z,w,d,n,cols,rows,levels=0){
    const height=levels||n*14+6,pitch=w/cols,span=d/rows;
    block(x,0,z,w,height,d,"#dbe9f5","#92afd4","#d4e5f7");
    for(let i=0;i<cols;i++){
     for(let j=0;j<n;j++){
      const l=x+i*pitch+1.6,y=j*14+3;
      block(l,y,z+.3,pitch-2.6,9,.4,glass(i,j));
      block(l+.7,y+6,z+.5,pitch-3.5,1.4,.15,"#a6d8ff");
      block(l+pitch*.45,y,z+.5,.8,9,.25,"#b5d3ec");
     }
     block(x+i*pitch,12,z+2,1.7,height-12,3,"#ffffff","#91a8c6");
    }
    for(let i=0;i<rows;i++){
     const l=z-i*span-1.6;
     for(let j=0;j<n;j++)block(x-.3,j*14+3,l,.3,9,span-3,"#aac6dc",dark()?glass(i,j):"#365e91");
     block(x-1.3,12,l+2,1.5,height-12,1.8,"#a1c3e3","#b2c9e2");
    }
    block(x-2,height-3,z+3,w+4,4,d+5,"#f7fbff","#bfd6ef");
    block(x+3,height+1,z-2,w-6,.5,d-5,"#b1c9de","#90abcd","#c1d6ed");
    block(x+6,height+1,z-9,w*.32,5,d*.26,"#e7f2ff");
   }
   function tree(x,z,h){
    const [u,v]=point(x,0,z);
    c.fillStyle="#416fb532";c.beginPath();c.ellipse(u+6,v,14,4,0,0,7);c.fill();
    c.fillStyle="#42698c";c.fillRect(u-1.7,v-h+1,3.4,h);
    const g=c.createRadialGradient(u-4,v-h-6,1,u,v-h,17);
    g.addColorStop(0,dark()?"#7ebac7":"#99e3d1");g.addColorStop(1,"#35879a");
    c.fillStyle=g;c.beginPath();c.ellipse(u,v-h,10,h*.76,-.07,0,7);c.fill();
   }
   block(-193,-9,131,383,10,244,"#9dbfe4","#8ba8d5","#deedfa");
   block(-190,1,127,376,.9,236,"#acc4e0","#acc4e0","#b1d9e1");
   block(-181,2,95,359,.4,181,"#fff","#fff","#d6e5f6");
   block(-56,2,126,122,1,46,"#bfd4ee","#aaa","#eaf4ff");
   for(const x of [165,140,110,80])tree(x,-78,18);
   wing(89,24,65,112,8,5,9);
   wing(-78,-18,167,63,2,12,5);
   wing(-153,33,66,117,8,5,10);
   wing(-96,54,211,66,9,16,5);
   block(72,0,57,25,134,30,"#e4f0fa");
   for(let j=0;j<9;j++)block(78,6+j*14,58,8,9,1,"#4072a5");
   block(-74,2,66,143,18,16,"#32547f");
   for(let i=0;i<14;i++)block(-72+i*10,3,67,8,14,1,"#70a7ca");
   for(let i=0;i<5;i++)block(-59+i*2,2+i*1.3,96-i*5,120-i*4,1.6,26-i*5,"#98b7d6");
   block(-84,20,81,151,23,29,"#f2f7ff");
   for(let i=0;i<25;i++)block(-81+6*i,22,82,2.4,18,1,"#497baa");
   block(-86,42,83,155,3,33,"#adc6e0");
   block(-77,16,85,145,4,19,"#4777af");
   block(-126,0,71,43,155,44,"#e6f1fc","#b4cbe3");
   for(let j=0;j<9;j++)for(let i=0;i<3;i++){
    block(-120+6*i,6+j*15+i*1.5,72,3,12,1,"#4f81a6");
    block(-127,8+j*15-i*1.5,45+i*6,1,12,3,"#aaa","#336295");
   }
   block(-130,144,75,51,43,52,"#3774bd","#24548f");
   block(-131,187,76,53,3,54,"#eef5fc");
   if(logo.naturalWidth){
    for(const side of [true,false]){
     const [u,v]=point(side?-130:-127,178,side?27:75);
     c.save();c.transform(side?a:b,side?b*k:-a*k,0,1,u,v);c.drawImage(logo,0,0,44,26);c.restore();
    }
   }
   for(const [x,z,h] of [[-172,-15,20],[-172,29,25],[-164,66,21],[157,48,22],[133,77,26],[103,102,18],[84,112,17],[-143,99,21],[-111,109,17],[-84,110,24]])tree(x,z,h);
 }
 requestAnimationFrame(frame);
 return canvas;
}
