// User-selected official library entries, reviewed against the source previews.
const author=(name,url)=>[{name,url}];
const iconNames=['Menu','Cancel','Search','Delete','Home','Lock','Time','Bookmark','Chart','Work','Calendar','Payment','Balance','User','Users','Alarm','Shopping Basket','Location','Navigation','Information','Plus','Notifications','Email','Tag'];
const algorithmNames=['Array - 10','Array numbered - 10','Array - 20','Array numbered - 20','Dataset/Hashing table - 5','Linked List vertical - 5','Datatable - 5','Linked List horizontal - 5','Left rotation','Right rotation','NIL - Single black','NIL - Double black','Red node filter','Black node filter','Tree - 4','Tree - 3','Tree - 2','Tree - 1','Matrix - 10x10','Matrix - 5x5','Matrix - 4x4','Matrix - 3x3'];
export const reviewedAdditionPacks=[
 {id:'awesome-icons',name:'通用图标',kind:'reference',seedVersion:12,captions:'external',source:'ferminrp/awesome-icons.excalidrawlib',names:iconNames,
  keep:iconNames.map((_,i)=>i).filter(i=>![1,13,14,20].includes(i)),authors:author('ferminrp','https://github.com/ferminrp')},
 {id:'algorithms',name:'算法与数据结构',kind:'reference',seedVersion:12,source:'intradeus/algorithms-and-data-structures-arrays-matrices-trees.excalidrawlib',
  names:algorithmNames,keep:[0,1,2,3,4,7,14,15,16,17,18,19,20,21],authors:author('intradeus','https://github.com/intradeus')},
 {id:'database-engineering',name:'数据库工程',kind:'reference',seedVersion:12,captions:'external',source:'oehrlis/db-eng.excalidrawlib',sourceIndices:[20,36],
  names:['程序员','加密密钥钱包'],keep:[0,1],authors:author('Stefan Oehrli','https://github.com/oehrlis')},
 {id:'computers',name:'计算机',kind:'reference',seedVersion:12,source:'ei-au/computers.excalidrawlib',sourceIndices:[1,2],
  names:['台式电脑','笔记本电脑'],keep:[0,1],authors:author("EI d'AU",'https://github.com/ei-au')},
];
const icons=[
 ['菜单',['菜单','menu'],'三条横向菜单线。'],null,
 ['搜索',['搜索','放大镜','search'],'圆形放大镜。'],
 ['删除',['删除','垃圾桶','delete','trash'],'带盖垃圾桶。'],
 ['主页',['主页','首页','房屋','home'],'正面房屋轮廓。'],
 ['锁',['锁','上锁','lock'],'闭合挂锁，表示锁定或访问保护。'],
 ['时钟',['时钟','时间','clock'],'圆形时钟及指针。'],
 ['书签',['书签','收藏','bookmark'],'下端有缺口的书签。'],
 ['柱状图',['柱状图','图表','bar chart'],'多根高低不同的柱状条。'],
 ['公文包',['公文包','手提包','briefcase'],'带提手的公文包，不是任意工作流程。'],
 ['日历',['日历','日期','calendar'],'带顶部装订结构的日历。'],
 ['银行卡',['银行卡','支付卡','信用卡','payment card'],'带条纹的支付卡，不是任意支付服务品牌。'],
 ['天平',['天平','权衡','balance scales'],'左右对称的天平。'],null,null,
 ['闹钟',['闹钟','定时提醒','alarm clock'],'带铃的闹钟。'],
 ['购物篮',['购物篮','购物','shopping basket'],'带提手的购物篮。'],
 ['定位标记',['定位','地点','location pin'],'地图定位图钉。'],
 ['导航箭头',['导航箭头','方向','navigation'],'倾斜指向的导航箭头。'],
 ['信息提示',['信息提示','说明提示','information icon'],'圆形中的信息提示符号。'],null,
 ['通知铃铛',['通知','铃铛','notification bell'],'通知铃铛。'],
 ['信封',['信封','电子邮件','邮件','email'],'闭合信封。'],
 ['标签',['标签','价格标签','tag'],'有孔的标签牌。'],
];
export const reviewedAdditionDefinitions={};
const define=(pack,i,value)=>{reviewedAdditionDefinitions[`lib-${pack}-${i}`]=value;};
icons.forEach((row,i)=>{
 if(!row)return;
 const [name,aliases,appearance]=row;
 define('awesome-icons',i,{name,aliases,depictionTerms:aliases,appearance,family:`awesome-${iconNames[i].toLowerCase().replaceAll(' ','-')}`});
});
algorithmNames.forEach((name,i)=>{
 let aliases=[],appearance='',family=`algorithm-${i}`;
 if(i<4){
  const size=i<2?10:20,numbered=i%2===1;
  aliases=['数组',`${size}格数组`,`${size}个元素的数组`,'array',...(numbered?['带下标数组','数组下标','indexed array']:[])];
  appearance=`横向 ${size} 个空白矩形单元格${numbered?'，自带 0 到 '+(size-1)+' 的下标':'，没有下标或数据值'}；格数与内置标注固定，整体缩放不会改变结构；没有可自动填值或重排的数据插槽。`;
  family=`array-${size}`;
 }
 if(i===4){aliases=['哈希表','散列表','hash table','hashing table'];appearance='五行 KEY / DATA 列及 0 到 4 的桶编号；是空白哈希表模板，不包含哈希计算结果。';}
 if(i===5||i===7){aliases=['链表','单链表',i===5?'纵向链表':'横向链表','linked list'];appearance=`${i===5?'纵向':'横向'}五节点链表，带数据/指针分格和连接；值为空白。`;family='linked-list';}
 if(i===6){aliases=['数据表','datatable'];appearance='五行数据表及 0 到 4 的行号，数据区为空。';}
 if(i===8||i===9){aliases=[i===8?'左旋转':'右旋转',i===8?'left rotation':'right rotation'];appearance=`${i===8?'左':'右'}旋转红色弯箭头，仅表示旋转方向，不包含树节点。`;}
 if(i===10||i===11){aliases=[i===10?'单黑 NIL':'双黑 NIL',i===10?'single black NIL':'double black NIL'];appearance=`红黑树的${i===10?'单黑':'双黑'} NIL 标记，不是普通数据库或流程节点。`;}
 if(i===12||i===13){aliases=[i===12?'红节点滤镜':'黑节点滤镜',i===12?'red node filter':'black node filter'];appearance=`半透明${i===12?'红':'黑'}圆形覆盖片，用于标注树节点颜色，不是完整树。`;}
 if(i>=14&&i<=17){const levels=19-i;aliases=['二叉树','树结构',`${levels}层二叉树`,'binary tree'];appearance=`${levels}层满二叉树，${2**levels-1}个空白圆形节点及父子连线；没有节点值，不等于任意不规则树。`;}
 if(i>=18){const size=[10,5,4,3][i-18];aliases=['矩阵',`${size}×${size}矩阵`,`${size}x${size} matrix`,'matrix'];appearance=`${size}×${size}空白矩阵，自带行列下标 0 到 ${size-1}；单元格内没有数据。`;}
 define('algorithms',i,{name,aliases,depictionTerms:aliases,appearance,family,...(i<8||i>=14?{template:true}:{})});
});
define('database-engineering',0,{name:'程序员',family:'programmer',aliases:['程序员','开发者','软件工程师','programmer','developer'],searchTerms:['人物','人','person','people'],depictionTerms:['程序员','开发者','软件工程师','programmer','developer'],appearance:'微笑人物坐在打开的电脑后，身穿蓝色上衣；表示程序员或开发者，不是数据库。'});
define('database-engineering',1,{name:'加密密钥钱包',family:'encryption-key-wallet',aliases:['加密密钥钱包','TDE密钥','主加密密钥','key wallet'],depictionTerms:['加密密钥钱包','TDE','主加密密钥','key wallet'],captionNames:['Wallet','TDE Master Encryption Key'],appearance:'红色排线方框内含钥匙和 Wallet、TDE Master Encryption Key 字样，表示数据库透明加密的主密钥钱包；不是支付钱包。'});
define('computers',0,{name:'台式电脑',family:'desktop-with-keyboard',aliases:['台式电脑','台式计算机','桌面电脑','desktop computer'],depictionTerms:['台式电脑','台式计算机','桌面电脑','desktop computer'],appearance:'正面桌面显示器、支架及独立键盘；是台式电脑，不是服务器。'});
define('computers',1,{name:'笔记本电脑',family:'laptop',aliases:['笔记本电脑','便携电脑','laptop','notebook computer'],depictionTerms:['笔记本电脑','便携电脑','laptop','notebook computer'],appearance:'打开的笔记本电脑，屏幕与一体式键盘底座；不是纸质笔记本或训练 Notebook。'});
