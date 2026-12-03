export interface LibraryToolCall {
 id:string;
 tool:'search_library'|'get_library_items'|'read_library';
 library?:string;
 state:'running'|'complete'|'error'|'cancelled';
 queries:string[];
 matches:Array<{id:string;name:string}>;
}
export interface LibraryActivity {calls:LibraryToolCall[];used:Array<{id:string;name:string}>}
export interface LibraryToolEvent {type:'library-tool';call:LibraryToolCall}
