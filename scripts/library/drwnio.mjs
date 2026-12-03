// MIT-licensed public community editions, pinned by the catalog sync revision.
// Source 8 repeats source 6's burning-angry character almost verbatim.
const emotions=[
 [0,'Sad character',['悲伤','难过','伤心','sad'],'低头、闭眼与垂直阴影，坐在笔记本电脑后的人物，表达悲伤。'],
 [1,'Character with an idea',['灵感','想到办法','有主意','idea'],'电脑前的人物抬头思考，头上有灯泡，表达产生灵感。'],
 [2,'Angry character',['愤怒','生气','angry'],'电脑前的人物皱眉，头上有蒸汽和怒气符号。'],
 [3,'Character enjoying music',['听音乐','享受音乐','music'],'戴耳机的人物微笑，周围有音符，面前有笔记本电脑。'],
 [4,'Character with a broken computer',['电脑故障','电脑坏了','崩溃','broken computer'],'人物面带黑线，笔记本屏幕有裂痕和故障符号。'],
 [5,'Crying character',['哭泣','流泪','crying'],'电脑前的人物双眼流泪，表达哭泣。'],
 [6,'Frustrated character',['烦躁','恼火','抓狂','frustrated'],'电脑前的人物皱眉，背后冒出火焰，表达强烈烦躁。'],
 [7,'Character in love',['恋爱','喜欢','心动','in love'],'电脑前的人物双眼为心形，周围有爱心。'],
 [9,'Confused character',['困惑','迷茫','不理解','confused'],'人物双眼为旋涡，坐在电脑前，表达困惑。'],
 [10,'Sleeping character',['睡着','困倦','打瞌睡','sleeping'],'电脑前闭眼的人物与 Z 字，表达打瞌睡。'],
 [11,'Neutral character',['平静人物','普通角色','neutral character'],'戴耳机的人物坐在电脑前，表情平静；不是任意用户、团队或业务服务的专用图标。'],
 [12,'Thinking character',['思考人物','人物思考','思考中的人','thinking character'],'侧头的人物与思考气泡，面前有笔记本电脑。'],
 [13,'Surprised character',['惊讶','吃惊','震惊','surprised'],'电脑前的人物瞪眼，头部周围有爆炸形强调线。'],
 [14,'Talking character',['说话人物','人物说话','交谈','talking character'],'人物侧头张嘴，旁边有小型声音符号，面前有笔记本电脑。'],
 [15,'Embarrassed character',['尴尬','不好意思','害羞','embarrassed'],'低头脸红的人物带汗滴，面前有笔记本电脑。'],
];
const authors=[{name:'drwnio.polyrand.net',url:'https://drwnio.polyrand.net/'}];
const hardwareNames=['CPU','GPU'];
export const drwnioPacks=[
 {id:'drwnio-storytelling',name:'Storytelling',kind:'character',source:'drwnio/storytelling.excalidrawlib',seedVersion:11,
  sourceIndices:emotions.map(([index])=>index),names:emotions.map(([,name])=>name),keep:emotions.map((_,i)=>i),authors},
 {id:'drwnio-hardware',name:'CPU & GPU',kind:'reference',source:'drwnio/drwnio.excalidrawlib',seedVersion:11,
  sourceIndices:[8,8],names:hardwareNames,keep:[0,1],authors,
  // Add an embedded identifying label to the author's public chip drawing.
  prepareItem(item,index){
   const elements=structuredClone(Array.isArray(item)?item:item.elements),body=elements.at(-1);
   const xs=body.points.map(point=>point[0]),ys=body.points.map(point=>point[1]);
   const cx=body.x+(Math.min(...xs)+Math.max(...xs))/2,cy=body.y+(Math.min(...ys)+Math.max(...ys))/2;
   elements.push({id:`drwnio-processor-label-${index}`,type:'text',x:cx-39,y:cy-22.5,
    width:78,height:45,angle:0,strokeColor:'#343a40',backgroundColor:'transparent',fillStyle:'solid',strokeWidth:1,
    strokeStyle:'solid',roughness:1,opacity:100,groupIds:[],seed:14820+index,version:1,versionNonce:14820+index,
    isDeleted:false,boundElements:null,updated:1,link:null,locked:false,text:hardwareNames[index],originalText:hardwareNames[index],
    fontSize:36,fontFamily:1,textAlign:'center',verticalAlign:'top',containerId:null,lineHeight:1.25});
   return {elements};
  }},
];
export const drwnioDefinitions=Object.fromEntries(emotions.map(([,name,aliases,appearance],index)=>[
 `lib-drwnio-storytelling-${index}`,{name,aliases,depictionTerms:[...aliases,name],appearance,family:`character-${index}`},
]));
hardwareNames.forEach((name,index)=>{
 const aliases=index===0?['CPU','中央处理器','处理器','中央处理单元']:['GPU','图形处理器','显卡','图形处理单元'];
 drwnioDefinitions[`lib-drwnio-hardware-${index}`]={name,aliases,depictionTerms:aliases,family:name.toLowerCase(),tintable:true,
  appearance:`四边有引脚的芯片轮廓，内部有 ${name} 字样；表示${index===0?'中央处理器':'图形处理器'}硬件，不代表模型、推理步骤或任意服务。`};
});
