// Source collection reviewed as native editable drawings, not a Microsoft endorsement.
export const microsoft365Pack={id:'microsoft-365',name:'Microsoft 365 icons',kind:'brand',
 source:'wictorwilen/microsoft-365-icons.excalidrawlib',seedVersion:8,
 authors:[{name:'Wictor Wilén',url:'https://www.wictorwilen.se'}],
 names:['LinkedIn','OneDrive','Microsoft Lists','Microsoft Stream','Microsoft Loop','Planner','Microsoft To Do','Microsoft Graph','Power BI','Power Automate','PowerApps','Viva Topics','Viva Insights','Viva Goals','Viva Connections','Viva Engage','Viva Learning','Microsoft Forms','OneNote','PowerPoint','Excel','Word','SharePoint','Delve','Outlook','Microsoft Teams','Active Directory','Visual Studio Code','Visual Studio','Bing','Azure DevOps','Windows','Microsoft Edge','Microsoft 365','App','Microsoft Azure','Microsoft'],
 // Existing LinkedIn/VS Code/Azure DevOps editions are retained; App is only a generic grid.
 keep:Array.from({length:37},(_,i)=>i).filter(i=>![0,27,30,34].includes(i))};
const aliases={1:['OneDrive','微软云盘'],2:['Microsoft Lists','微软Lists'],3:['Microsoft Stream'],4:['Microsoft Loop'],5:['Microsoft Planner'],6:['Microsoft To Do','微软待办'],7:['Microsoft Graph'],
 8:['Power BI','PowerBI','微软PowerBI'],9:['Power Automate','PowerAutomate'],10:['Power Apps','PowerApps'],17:['Microsoft Forms','微软Forms'],18:['OneNote','微软OneNote'],19:['PowerPoint','PPT'],20:['Excel','微软Excel'],
 21:['Microsoft Word','微软Word','Word软件','Word'],22:['SharePoint','微软SharePoint'],23:['Microsoft Delve'],24:['Outlook','微软Outlook'],25:['Microsoft Teams','Teams'],26:['Azure Active Directory','Active Directory'],28:['Visual Studio'],29:['Microsoft Bing','Bing'],31:['Microsoft Windows','Windows'],32:['Microsoft Edge','Edge浏览器'],33:['Microsoft 365','Microsoft365','M365','M365办公套件','Office 365'],35:['Azure','Microsoft Azure','微软Azure'],36:['Microsoft','微软']};
export const microsoft365Definitions=Object.fromEntries(microsoft365Pack.names.map((name,index)=>[`lib-microsoft-365-${index}`,{
 name:index===8?'Microsoft Power BI':index===9?'Microsoft Power Automate':index===10?'Microsoft Power Apps':index===21?'Microsoft Word':index===22?'Microsoft SharePoint':index===24?'Microsoft Outlook':name,
 aliases:aliases[index]||[],appearance:`${name} 的社区原生可编辑产品标志（Microsoft 365 icons 源集）。仅表示该产品，不表示任意同类业务能力。`,
 ...(index===21?{depictionTerms:aliases[21]}:{}),
 ...(index===32?{aliases:[...aliases[32],'浏览器','网页浏览器','browser','web browser'],
  depictionTerms:[...aliases[32],'浏览器','网页浏览器','browser','web browser'],
  appearance:'Microsoft Edge 蓝绿旋涡浏览器标志；可表示 Edge 或未指定品牌的浏览器入口，不能替代用户明确指定的其他浏览器品牌。'}:{}),
}]));
