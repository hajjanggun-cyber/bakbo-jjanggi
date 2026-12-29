importScripts('/vendor/h264.js');
onmessage=async ({data:{base,vertical,total}})=>{
  let encoder;
  try{
    const {clock}=await import('./clock.js?v=shortAnswer1');
    const font=await new FontFace('Bakbo','url(/assets/cover.woff)',{weight:'700'}).load();
    self.fonts.add(font);
    const {width,height}=base;
    const ctx=new OffscreenCanvas(width,height).getContext('2d',{willReadFrequently:true,alpha:false});
    encoder=await HME.createH264MP4Encoder();
    encoder.width=width;encoder.height=height;encoder.frameRate=30;
    encoder.speed=8;encoder.quantizationParameter=17;
    encoder.initialize();
    for(let i=0;i<total;i++){
      ctx.drawImage(base,0,0);clock(ctx,vertical,i,total);
      encoder.addFrameRgba(ctx.getImageData(0,0,width,height).data);
      if(i%10===0)postMessage({progress:Math.floor(100*i/total)});
    }
    encoder.finalize();
    const bytes=encoder.FS.readFile(encoder.outputFilename);
    postMessage({bytes},[bytes.buffer]);
  }catch(e){postMessage({error:String(e)})}
  finally{encoder?.delete();base.close()}
};
