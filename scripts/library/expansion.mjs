// Extend subject coverage with reviewed references, not interchangeable generic icons.
const all = length => Array.from({length}, (_, i) => i);
const electricalVersion = 16;
const electricalKeep = [0,1,4,5,6,7,8,9,10,11,12,13,14];
const awsNames = ['Lambda','AppSync','API Gateway','DynamoDB','Aurora','EventBridge','SQS','SNS','S3','CloudFront','SES','CloudWatch','Step Functions','Amplify','Cognito','Kinesis','EFS','WAF','VTL resolver','JavaScript resolver','CodePipeline','CloudTrail','Route 53','EventBridge Pipes'];
export const expansionPacks = [
  {id:'biology',name:'生物科普',kind:'knowledge',source:'sharathsanketh/biology.excalidrawlib',seedVersion:6,
    names:['Biological virus','Bacteria','Human brain','Cell illustration'],keep:all(4),
    authors:[{name:'Sanketh',url:'https://www.linkedin.com/in/sankethsharath/'}]},
  {id:'electrical',name:'电气工程符号',kind:'notation',source:'risjain/electrical-engineering.excalidrawlib',seedVersion:electricalVersion,
    names:['光伏板','单线图变压器','Incomplete conversion symbol','ABC / DQ0 conversion block','带铁芯变压器','电气母排','电感','断路器','电压互感器','电流互感器','电阻（锯齿形）','电气接地','交流电压源','电容（曲板）','继电器组件'],
    keep:electricalKeep,
    authors:[{name:'Ris Jain',url:'https://github.com/risjain'}]},
  {id:'network-locations',name:'建筑与部署场景',kind:'scene',source:'jgodoy/network-locations.excalidrawlib',seedVersion:6,captions:'external',
    names:['Corporate headquarters','Office building','City skyline','Detached house','Datacenter racks'],keep:all(5),
    authors:[{name:'Jorge Godoy',url:'https://github.com/jgodoy'}]},
  {id:'expressive-people',name:'情境人物',kind:'character',source:'dhtoran/stick-people.excalidrawlib',seedVersion:6,
    names:['Stick man looking left','Talking person (stick figure)','Standing woman (stick figure)','Thinking woman (stick figure)','Thinking man (stick figure)','Standing man (stick figure)','Person with top hat'],keep:[1,3],
    authors:[{name:'David Hurt',url:'https://github.com/dhtoran'}]},
  {id:'aws-serverless',name:'AWS 无服务器服务',kind:'brand',source:'stojanovic/aws-serverless-icons-v2.excalidrawlib',seedVersion:6,captions:'external',
    names:awsNames.map(name=>'AWS '+name),keep:all(24),
    authors:[{name:'slobodan',url:'https://slobodan.me'}]},
];

const biology = [
  {aliases:['生物病毒','病毒结构','病毒颗粒','病毒科普','biological virus','virus particle'],appearance:'彩色卡通病毒颗粒，含外部突起与内部结构；用于生物科普，不表示计算机病毒或安全威胁。'},
  {aliases:['细菌','细菌结构','bacteria'],appearance:'三种不同外形的彩色细菌组合，用于微生物科普；不是细胞结构的精确比例模型。'},
  {aliases:['大脑','人脑','脑部','human brain'],appearance:'粉色人脑侧面轮廓与脑回纹理，适合科普示意；不是脑网络、思维导图或 AI 模型标志。'},
  {aliases:['细胞','细胞结构','细胞科普','cell illustration','cell structure'],appearance:'含细胞核与多种细胞器的彩色细胞插画，用于概念科普；没有经过核对的植物/动物类型细分，不是精确组织学图谱。'},
];
const electrical = [
  ['光伏板','太阳能电池板','PV panel','photovoltaic panel'],['单线图变压器','单线变压器','single-line transformer'],[],
  ['三相坐标变换','ABC/DQ0坐标变换','ABC DQ0 conversion'],['带铁芯变压器','铁芯变压器','transformer with core'],['母排','电气母线','bus bar'],
  ['电感','电感器','inductor'],['断路器','circuit breaker'],['电压互感器','potential transformer'],
  ['电流互感器','current transformer'],['电阻','电阻器','resistor'],['电气接地','接地符号','electrical ground'],
  ['交流电源','交流电压源','AC source','AC voltage source'],['电容','电容器','capacitor'],['继电器','电气继电器','relay assembly'],
];
const places = [
  {aliases:['公司总部','企业总部','总部办公楼'],captionNames:['#CorporateOffice'],appearance:'多栋高层办公楼组成的企业总部场景；不表示业务服务或软件组织结构。'},
  {aliases:['办公楼','办公建筑','office building'],captionNames:['#Office'],appearance:'单栋多层办公楼，窗户与入口清晰；不是 Microsoft Office 软件标志。'},
  {aliases:['城市','城市天际线','城市场景','city skyline'],captionNames:['#City'],appearance:'圆形轮廓中的楼群与街区，表示城市地理场景。'},
  {aliases:['住宅','独栋住宅','房屋','detached house'],captionNames:['#House'],appearance:'红色坡屋顶、门窗与烟囱的独栋住宅；不表示仓储服务或库存。'},
  {aliases:['数据中心','机房','数据中心机柜','data center','datacenter'],captionNames:['#DataCenter'],appearance:'多组服务器机柜组成的数据中心场景；不是数据库、缓存或业务服务图标。'},
];
const awsCaptions = ['AWS Lambda','AWS AppSync','Amazon API Gateway','Amazon DynamoDB','Amazon Aurora','Amazon EventBridge','Amazon SQS','Amazon SNS','Amazon S3','Amazon CloudFront','Amazon SES','Amazon Cloudwatch','AWS Step Functions','AWS Amplify','Amazon Cognito','Amazon Kinesis','Amazon EFS','AWS WAF','VTL resolver','Javascript resolver','AWS CodePipeline','AWS CloudTrail','Amazon Route 53','EventBridge Pipe'];
const awsAliases = {
  'API Gateway':['Amazon API Gateway','AWS API网关','亚马逊API网关'],
  'DynamoDB':['DynamoDB','Amazon DynamoDB'],Aurora:['Amazon Aurora','AWS Aurora'],
  AppSync:['AppSync','Amazon AppSync'],EventBridge:['EventBridge','Amazon EventBridge'],
  SQS:['Amazon SQS','SQS'],SNS:['Amazon SNS','SNS'],S3:['Amazon S3','S3'],
  CloudFront:['CloudFront','Amazon CloudFront'],SES:['Amazon SES'],CloudWatch:['CloudWatch','Amazon CloudWatch'],
  'Step Functions':['AWS StepFunctions','Amazon Step Functions'],Cognito:['Cognito','Amazon Cognito'],
  Kinesis:['Amazon Kinesis'],EFS:['Amazon EFS'],WAF:['AWS WAF','Amazon WAF'],
  CodePipeline:['AWS CodePipeline','Amazon CodePipeline'],CloudTrail:['CloudTrail','AWS CloudTrail'],
  'Route 53':['AWS Route53','Amazon Route 53'], 'EventBridge Pipes':['AWS EventBridgePipe','Amazon EventBridge Pipes'],
};
export const expansionDefinitions = {};
const define = (pack, index, value) => { expansionDefinitions[`lib-${pack}-${index}`] = value; };
biology.forEach((value,i)=>define('biology',i,value));
electrical.forEach((aliases,i)=>define('electrical',i,{
  aliases,appearance:'电气工程参考符号：'+expansionPacks[1].names[i]+'；字母与端口是符号内容，不是业务节点名称。',
  introducedIn:electricalKeep.includes(i)&&i!==0&&i!==4?electricalVersion:6,
}));
places.forEach((value,i)=>define('network-locations',i,value));
define('expressive-people',1,{aliases:['讲解人物','讲解者','演讲人物','talking person'],appearance:'蓝色线条火柴人，一手抬起、另一手叉腰，表示讲解姿态；没有具体职业制服。'});
define('expressive-people',3,{aliases:['思考人物','思考中的女性','思考的人','thinking woman'],appearance:'蓝色线条、橙色头发与裙装的女性火柴人，手扶头部呈思考姿态；不是通用女性或用户符号。'});
awsNames.forEach((name,i)=>define('aws-serverless',i,{
  aliases:awsAliases[name]||['Amazon '+name],captionNames:[awsCaptions[i]],
  appearance:`AWS ${name} 的专用产品图案；只表示该 AWS 产品，不能代替同名通用能力。图外产品目录文字已移除，图内识别符号保留。`,
}));
