import { createRequire } from 'node:module';
const {lua,lauxlib,lualib,to_luastring,to_jsstring}=createRequire(import.meta.url)('fengari');

/** Executes the actual Lua transaction. It models the four Redis commands, not network/durability. */
export class LuaLedgerHarness {
  private fields=new Map<string,Map<string,string>>();
  private strings=new Map<string,{value:number;expires?:number}>();
  private state=lauxlib.luaL_newstate();
  constructor() {
    const L=this.state;lualib.luaL_openlibs(L);
    lua.lua_newtable(L);
    this.method('decode',()=>this.push(JSON.parse(lua.lua_tojsstring(L,1))));
    this.method('encode',()=>lua.lua_pushstring(L,to_luastring(JSON.stringify(this.read(1)))));
    lua.lua_setglobal(L,to_luastring('cjson'));
    lua.lua_newtable(L);
    this.method('call',()=>{
      const values=Array.from({length:lua.lua_gettop(L)},(_,i)=>lua.lua_tojsstring(L,i+1) || String(lua.lua_tonumber(L,i+1)));
      const [op,key,field,value]=values;
      if (op==='TIME') return this.push([String(Math.floor(Date.now()/1000)),String((Date.now()%1000)*1000)]);
      const current=this.strings.get(key);
      if(current?.expires && current.expires<=Date.now())this.strings.delete(key);
      if(op==='GET')return this.push(this.strings.has(key)?String(this.strings.get(key)!.value):false);
      if(op==='INCR'){
        const record=this.strings.get(key)||{value:0};record.value++;this.strings.set(key,record);return this.push(record.value);
      }
      if(op==='EXPIRE'){
        const record=this.strings.get(key);if(record)record.expires=Date.now()+Number(field)*1000;return this.push(record?1:0);
      }
      if(op==='TTL'){
        const record=this.strings.get(key);
        return this.push(!record?-2:record.expires===undefined?-1:Math.max(0,Math.ceil((record.expires-Date.now())/1000)));
      }
      const hash=this.fields.get(key) || new Map<string,string>();this.fields.set(key,hash);
      if(op==='HSCAN')return this.push(['0',[...hash.entries()].filter(([name])=>name.startsWith('t:')).flat()]);
      if (op==='HGET') return this.push(hash.get(field) ?? false);
      if (op==='HSET') {hash.set(field,value);return this.push(1);}
      if (op==='HINCRBY') {const n=Number(hash.get(field)||0)+Number(value);hash.set(field,String(n));return this.push(n);}
      throw new Error(`Unsupported test Redis command: ${op}`);
    });
    lua.lua_setglobal(L,to_luastring('redis'));
  }
  private method(name:string,work:()=>void) {
    lua.lua_pushjsfunction(this.state,()=>{work();return 1;});lua.lua_setfield(this.state,-2,to_luastring(name));
  }
  private push(value:unknown):void {
    const L=this.state;
    if (value===null || value===undefined) {lua.lua_pushnil(L);return;}
    if (typeof value==='number') {lua.lua_pushnumber(L,value);return;}
    if (typeof value==='string') {lua.lua_pushstring(L,to_luastring(value));return;}
    if (typeof value==='boolean') {lua.lua_pushboolean(L,value);return;}
    lua.lua_newtable(L);
    for (const [key,item] of Object.entries(value)) {
      this.push(Array.isArray(value) ? Number(key)+1 : key);this.push(item);lua.lua_settable(L,-3);
    }
  }
  private read(index:number):unknown {
    const L=this.state,position=lua.lua_absindex(L,index),type=lua.lua_type(L,position);
    if (type===lua.LUA_TSTRING) return to_jsstring(lua.lua_tolstring(L,position));
    if (type===lua.LUA_TNUMBER) return lua.lua_tonumber(L,position);
    if (type===lua.LUA_TBOOLEAN) return lua.lua_toboolean(L,position);
    if (type!==lua.LUA_TTABLE) return null;
    const entries:Array<[string|number,unknown]>=[];
    lua.lua_pushnil(L);
    while (lua.lua_next(L,position)) {entries.push([this.read(-2) as string|number,this.read(-1)]);lua.lua_pop(L,1);}
    if (entries.length && entries.every(([key])=>typeof key==='number')) {
      const result:unknown[]=[];entries.forEach(([key,value])=>{result[Number(key)-1]=value;});return result;
    }
    return Object.fromEntries(entries);
  }
  async eval(script:string,count:number,...values:string[]):Promise<string> {
    const L=this.state;lua.lua_settop(L,0);
    this.push(values.slice(0,count));lua.lua_setglobal(L,to_luastring('KEYS'));
    this.push(values.slice(count));lua.lua_setglobal(L,to_luastring('ARGV'));
    if (lauxlib.luaL_dostring(L,to_luastring(script))!==lua.LUA_OK) throw new Error(lua.lua_tojsstring(L,-1));
    return this.read(-1) as string;
  }
  async hget(key:string,field:string) {return this.fields.get(key)?.get(field);}
  async flushall() {this.fields.clear();this.strings.clear();}
  close() {lua.lua_close(this.state);}
}
