// Native public-library sources at the repository's pinned revision.
// Fixed sample content is a template, not an automatically parameterized widget.
const forms=[
 ['表单按钮','Button','按钮组件'],['分段按钮组','Segmented buttons','分段控件'],['组合下拉框','ComboBox','组合框'],
 ['日期输入框','Date input','日期选择器'],['数字步进器','Numeric stepper','数字输入框'],['开关控件','Toggle','切换开关'],
 ['下拉按钮','Dropdown button','菜单按钮'],['向右按钮','Next button','下一步按钮'],['向左按钮','Previous button','上一步按钮'],
 ['添加图标','Add icon','加号图标'],['书签图标','Bookmark icon','书签'],['帮助图标','Help icon','问号图标'],
 ['媒体控制按钮组','Media controls','播放控制'],['未选中复选框','Unchecked checkbox','复选框'],['选中复选框','Checked checkbox','复选框选中状态'],
 ['半选复选框','Indeterminate checkbox','半选状态'],['禁用复选框','Disabled checkbox','复选框禁用状态'],
 ['禁用选中复选框','Disabled checked checkbox','禁用且选中'],['禁用半选复选框','Disabled indeterminate checkbox','禁用且半选'],
 ['未选中单选框','Unchecked radio','单选按钮'],['选中单选框','Checked radio','单选框选中状态'],
 ['中间态单选框示例','Indeterminate radio','单选框样例'],['禁用单选框','Disabled radio','单选框禁用状态'],
 ['禁用选中单选框','Disabled checked radio','单选框禁用且选中'],['禁用中间态单选框示例','Disabled indeterminate radio','单选框样例'],
 ['富文本工具栏','Rich text toolbar','编辑器工具栏'],
];
const lofi=[
 ['按钮状态示例','Buttons','按钮样式'],['输入框状态示例','Input Field Text','输入验证'],['下拉菜单示例','Dropdown','下拉选项'],
 ['提示消息示例','Alerts','通知提示'],['表单选项示例','Forms','复选和单选'],['标签示例','Tags','标签控件'],
 ['徽标状态示例','Badges','徽标控件'],['面包屑示例','Breadcrumbs','面包屑导航'],['小型图表示例','Charts','图表占位'],
 ['常用界面图标组','Icons','界面图标'],['图片占位示例','Images','图片占位'],['界面文字层级示例','Text','标题和正文'],
 ['文本占位区域','Placeholder text','文本占位'],['网页页眉示例','Header','网页头部'],['内容卡片示例','Card','卡片组件'],
 ['数据表格示例','Table','表格组件'],['页签导航示例','Tabs','标签页'],['搜索框示例','Search','搜索组件'],
 ['侧栏导航示例','Sidebar','侧边导航'],['网页首屏示例','Hero','首屏组件'],['手机界面线框','Phone','手机页面框架'],
 ['桌面页面线框','Desktop','桌面页面框架'],['平板界面线框','Tablet','平板页面框架'],
];
const web=[
 ['圆形通知角标组','Circular badges','通知角标'],['方形通知角标组','Square badges','通知角标'],
 ['警告提示框示例','Warning alert','警告消息'],['错误提示框示例','Error alert','错误消息'],
 ['成功提示框示例','Success alert','成功消息'],['信息提示框示例','Information alert','信息消息'],
 ['网站指标栏示例','Website metrics','指标展示'],['个人网站框架示例','Web Template','网页框架'],
 ['三档定价卡片示例','Pricing cards','价格方案'],
];
export const discoveryPacks=[
 {id:'form-controls',name:'表单控件',kind:'reference',source:'g-script/forms.excalidrawlib',rows:forms},
 {id:'lofi-ui',name:'低保真界面组件',kind:'reference',source:'spfr/lo-fi-wireframing-kit.excalidrawlib',rows:lofi},
 {id:'web-components',name:'网页组件',kind:'reference',source:'excacomp/web-kit.excalidrawlib',rows:web},
].map(pack=>({...pack,seedVersion:15,captions:'external',names:pack.rows.map(row=>row[0]),keep:pack.rows.map((_,index)=>index)}));
export const discoveryDefinitions=Object.fromEntries(discoveryPacks.flatMap(pack=>pack.rows.map(([name,english,alias],index)=>{
 const template=pack.id!=='form-controls'||![5,9,10,11].includes(index);
 const frame=pack.id==='lofi-ui'&&index>=20;
 return [`lib-${pack.id}-${index}`,{name,family:`${pack.id}-${index}`,introducedIn:15,aliases:[english,alias],
  captionNames:[english],...(template&&!frame?{template:true}:{}),
  appearance:`${name}；来自 ${pack.name} 的原生可编辑线框。${template&&!frame?'保留源组件的固定示例内容与状态；是可复用样例，不会自动改写内部文字、数据或状态，不替代用户指定的新内容。':'表示该界面对象本身，不表示后台服务。'}`}];
})));
