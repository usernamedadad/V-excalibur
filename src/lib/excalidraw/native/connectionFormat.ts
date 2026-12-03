/** Explain competing arrow representations without inventing endpoints. */
export function invalidConnection(value:unknown):string|undefined{
  if(!value||typeof value!=='object'||!('type' in value)||value.type!=='arrow'||!('connection' in value))return;
  const item=value as Record<string,unknown>,connection=item.connection;
  if(!connection||typeof connection!=='object'||Array.isArray(connection))return;
  if(!('start' in connection)||!('end' in connection))return 'connection必须同时声明真实start/end端点ID（side可省略由程序选择），channels只用于完整connection内部。选择声明式连接时补全端点并移除points/width/height/start/end等几何字段、x/y置0；选择显式路径时移除整个connection。不能只修改x/y。';
  if(item.points!==undefined||item.width!==undefined||item.height!==undefined||item.start!==undefined||item.end!==undefined)
    return '声明式connection与显式路径不能混用。保留真实connection.start/end及可选channels时移除points/width/height/start/end等几何字段、x/y置0；若确需显式路径则移除整个connection。';
}
