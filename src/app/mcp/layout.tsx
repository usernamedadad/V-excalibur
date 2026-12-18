import type {Metadata} from 'next';
import type {ReactNode} from 'react';

export const metadata:Metadata={
  title:'V-Excalibur MCP · 从代码到可编辑的架构图',
  description:'连接编程代理，生成可编辑的 Excalidraw 图稿。下载本地 MCP 服务，试用路径追踪和图稿导出。',
};
export default function McpLayout({children}:{children:ReactNode}){return children;}
