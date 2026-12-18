// Synthetic architecture; never reads a project or calls a model.
export const main={
  title:'订单送达链路',direction:'right',
  nodes:[
    {id:'client',label:'订单页面',detail:'提交配送请求',drawing:'browser'},
    {id:'dispatch',label:'配送服务',detail:'校验地址并分配仓库',drawing:'server',emphasis:'focus'},
    {id:'inventory',label:'库存系统',detail:'预留货品与可用库存',drawing:'database'},
  ],
  edges:[
    {from:'client',to:'dispatch',label:'创建订单',emphasis:'focus'},
    {from:'dispatch',to:'inventory',label:'预留库存',emphasis:'focus'},
  ]
};
export const extra={
  title:'异常处理分支',direction:'right',
  nodes:[
    {id:'retry',label:'重试队列',detail:'保留可再次派送的任务',drawing:'queue',emphasis:'support'},
    {id:'manual',label:'人工复核',detail:'处理多次重试失败',drawing:'person'},
  ],
  edges:[{from:'retry',to:'manual',label:'超过限次',kind:'event',emphasis:'exception'}]
};
