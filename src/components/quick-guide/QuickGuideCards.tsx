import Link from "next/link";
import {Cable,ArrowUpRight,Cloud,Database,MousePointer2,Sparkles} from 'lucide-react';

export default function QuickGuideCards({en,onModels,onClose}:{onClose:()=>void;en:boolean;onModels?:()=>void}){
  return <div className="guide-card-grid">
    <section className="guide-info-card guide-card-data">
      <header><span className="guide-card-icon"><Database size={21} strokeWidth={1.6}/></span><h3>{en?'Where is my work saved?':'作品保存在哪里？'}</h3></header>
      <ul>
        <li>{en?<>Drawings stay in <strong>this browser</strong>.</>:<>作品保存在<strong>当前浏览器</strong>。</>}</li>
        <li>{en?'Relevant inputs are sent to your selected model for generation.':'生成时，相关输入会发送给你选择的模型。'}</li>
        <li>{en?<>Before clearing browser data or switching devices, <a href="/docs#storage" target="_blank" rel="noopener noreferrer">export a backup<ArrowUpRight size={12}/></a></>:<>清理浏览器数据或更换设备前，记得<a href="/docs#storage" target="_blank" rel="noopener noreferrer">导出备份<ArrowUpRight size={12}/></a></>}</li>
      </ul>
    </section>
    <section className="guide-info-card guide-card-results">
      <header><span className="guide-card-icon"><Sparkles size={21} strokeWidth={1.6}/></span><h3>{en?'Why do results vary?':'为什么效果与示例不同？'}</h3></header>
      <ul>
        <li>{en?<>Results depend on the <strong>model, prompt and thinking mode</strong>.</>:<>效果受<strong>模型能力、提示词和思考模式</strong>影响。</>}</li>
        <li>{en?<>Thinking may improve <strong>complex relationships and composition</strong>.</>:<>开启思考，可能改善<strong>复杂关系与构图组织</strong>。</>}</li>
        <li>{en?<>The tradeoff: <strong>more time and model usage</strong>. Simple tasks may not need it.</>:<>代价是<strong>等待更久、模型用量更多</strong>，简单任务未必需要。</>}</li>
      </ul>
    </section>
    <section className="guide-info-card guide-card-editing">
      <header><span className="guide-card-icon"><MousePointer2 size={21} strokeWidth={1.6}/></span><h3>{en?'Which mode should I choose?':'两种绘图模式怎么选？'}</h3></header>
      <div className="guide-mode-summary">
        <div><h4>Excalidraw<span>{en?'Free layouts':'自由排版'}</span></h4><span>{en?'Drag and edit directly, or select an area for AI edits.':'直接拖动编辑，也可选中局部让 AI 修改。'}</span></div>
        <div><h4>Mermaid<span>{en?'Structured diagrams':'结构化图表'}</span></h4><span>{en?'Edit through chat, view, copy or export source.':'通过对话修改，源码可查看、复制或导出。'}</span><span>{en?'Individual elements cannot be dragged.':'不支持直接拖动图中元素。'}</span></div>
      </div>
    </section>
    <section className="guide-info-card guide-card-service">
      <header><span className="guide-card-icon"><Cloud size={21} strokeWidth={1.6}/></span><h3>{en?'Are built-in models always available?':'内置模型会一直可用吗？'}</h3></header>
      <ul>
        <li>{en?<>Built-in services have <strong>usage limits</strong>.</>:<>内置服务有<strong>使用额度</strong>。</>}</li>
        <li>{en?'Maintenance or provider changes may pause the service.':'项目维护或服务商调整时，可能暂停或中断。'}</li>
        <li>{en?<>You can also <strong>connect your own model API</strong>.</>:<>也可以<strong>连接自己的模型 API</strong>。</>}</li>
      </ul>
      {onModels&&<button type="button" className="guide-model-link" onClick={onModels}>{en?'Model settings':'模型设置'}<ArrowUpRight size={14}/></button>}
    </section>
    <Link className="guide-mcp" href="/mcp" onClick={onClose}>
      <Cable size={21}/><span><strong>{en?'Can my agent draw from code?':'能让 Agent 直接读项目画图吗？'}</strong>
      {en?'Connect V-Excalibur MCP to trace calls and export editable architecture diagrams.':'接入 V-Excalibur MCP，让 Agent 梳理调用链，生成可编辑的架构图。'}</span>
      <b>{en?'Set up MCP':'接入 MCP'} <ArrowUpRight size={15}/></b>
    </Link>
  </div>;
}
