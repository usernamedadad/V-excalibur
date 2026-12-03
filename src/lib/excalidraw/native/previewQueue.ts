type PreviewWork=(current:()=>boolean)=>Promise<void>;

/** At most one conversion in flight; newer drafts replace queued work. Reading
 * SSE never waits for painting. Invalidation prevents a stale async frame from
 * appearing after correction, cancellation or the final commit. */
export class NativePreviewQueue {
  private pending?:PreviewWork;
  private active?:Promise<void>;
  private timer?:ReturnType<typeof setTimeout>;
  private epoch=0;
  private lastStarted=-Infinity;
  private disposed=false;
  constructor(private readonly interval:number,private readonly onError:(error:unknown)=>void){}
  schedule(work:PreviewWork){
    if(this.disposed)return;
    this.pending=work;
    this.arm();
  }
  private arm(){
    if(this.disposed||this.active||this.timer!==undefined||!this.pending)return;
    this.timer=setTimeout(()=>{
      this.timer=undefined;
      const work=this.pending;
      this.pending=undefined;
      if(!work)return;
      const epoch=this.epoch,current=()=>!this.disposed&&epoch===this.epoch;
      this.lastStarted=performance.now();
      this.active=Promise.resolve().then(()=>work(current)).catch(error=>{
        if(current())this.onError(error);
      }).finally(()=>{this.active=undefined;this.arm();});
    },Math.max(0,this.interval-(performance.now()-this.lastStarted)));
  }
  private clearPending(){
    this.pending=undefined;
    clearTimeout(this.timer);
    this.timer=undefined;
  }
  invalidate(){this.epoch++;this.clearPending();}
  // Completion drains a valid in-flight frame instead of losing the first
  // preview to a slow font load. Only cancellation/reset invalidates that frame.
  async settle(){this.clearPending();await this.active;}
  dispose(){this.invalidate();this.disposed=true;}
}
