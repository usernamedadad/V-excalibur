const rows = [
 ['Web Application',['网页应用','Web端','浏览器','web application','browser','Web'],'浏览器搜索页面，含彩色 Google 字样、地址区和搜索框。'],
 ['Archive',['归档','档案','档案盒','archive'],'带纸张叠层、抽屉把手的归档盒。'],
 ['Stack Storage',['堆栈存储','存储栈','stack storage'],'仓库形外壳内有多层横向存储单元。'],
 ['Load Balancer',['负载均衡','负载均衡器','load balancer'],'竖向面板内多个节点和分流箭头，表示请求分配。'],
 ['Object Storage',['对象存储','object storage'],'圆柱容器内有三角、菱形和圆形对象。'],
 ['Mobile',['移动端','手机','移动App','mobile app','smartphone'],'圆角智能手机，含彩色屏幕、应用图片和段落细节。'],
 ['Cache',['缓存','键值缓存','cache'],'圆角面板内有 Key/Value 对应行，表示键值缓存。'],
 ['Message Queue',['消息队列','消息缓冲','message queue','MQ'],'横向箭头通道内排列多个信封，表示排队的消息。'],
 ['CDN',['CDN','内容分发','内容分发网络'],'云朵内有 CDN 字样，右侧有流量箭头。'],
 ['Cold Storage',['冷存储','冷数据','cold storage'],'带雪花符号的圆柱存储容器。'],
 ['Relational DB',['关系数据库','关系型数据库','relational database','relational DB'],'三段堆叠圆柱和三个圆形指示点，表示关系型数据库。'],
 ['Columnar DB',['列式数据库','列存储','columnar database','columnar DB'],'圆柱容器内排列竖向数据列，表示列式数据库。'],
 ['Graph DB',['图数据库','图存储','graph database','graph DB'],'圆柱容器内有互相连接的节点，表示图数据库。'],
];
export const systemDesignPack = {
 id:'system-design',name:'System Design Components',kind:'reference',seedVersion:10,captions:'external',
 source:'rohanp/system-design.excalidrawlib',
 sourceIndices:[23,21,12,16,7,22,13,17,20,8,6,10,11],
 names:rows.map(([name])=>name),keep:rows.map((_,index)=>index).filter(index=>index!==5),
 authors:[{name:'Rohan Pithadiya',url:'https://github.com/Rohanpithadiya'}],
};
export const systemDesignDefinitions = Object.fromEntries(rows.map(([name,aliases,appearance],index)=>[
 `lib-system-design-${index}`,{name,aliases,depictionTerms:aliases,family:`system-design-${name.toLowerCase().replaceAll(' ','-')}`,
 appearance,captionNames:[name],tintable:![0,5].includes(index)},
]));
