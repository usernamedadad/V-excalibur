import { expect, it } from "vitest";
import { nativeEditContext } from "./editContext";

it("projects actual design, label ownership and connector references without runtime metadata", () => {
  const scene = [
    { id: "card", type: "rectangle", x: 60, y: 70, width: 200, height: 80, seed: 15, version: 3,
      boundElements: [{ id: "label", type: "text" }], groupIds: ["region"], strokeColor: "#123456" },
    { id: "label", type: "text", x: 80, y: 90, text: "wrapped\ntext", originalText: "wrapped text", containerId: "card", fontFamily: 5 },
    { id: "link", type: "arrow", x: 260, y: 110, points: [[0, 0], [90, 0]], startBinding: { elementId: "card", focus: 0.2 } },
    { id: "photo", type: "image", x: 5, y: 10, width: 40, height: 40, fileId: "private-image" },
    { id: "deleted", type: "rectangle", isDeleted: true },
  ];
  const result = nativeEditContext(scene);
  expect(result.currentScene[0]).toEqual({ id: "card", type: "rectangle", x: 60, y: 70, width: 200, height: 80,
    groupIds: ["region"], strokeColor: "#123456" });
  expect(result.currentScene[1].text).toBe("wrapped text");
  expect(result.currentScene[2].start).toEqual({ id: "card" });
  expect(result.boundLabels).toEqual([{ textId: "label", shapeId: "card" }]);
  expect(result.readOnlyElements[0].id).toBe("photo");
  expect(JSON.stringify(result)).not.toMatch(/seed|version|focus|fileId|deleted/);
  expect(scene[1].text).toBe("wrapped\ntext");
});

it("keeps actual frame membership including preserved image children", () => {
  const result = nativeEditContext([
    { id: "f", type: "frame", x: 0, y: 0, width: 300, height: 300 },
    { id: "i", type: "image", frameId: "f", x: 10, y: 10, width: 40, height: 40 },
  ]);
  expect(result.currentScene[0].children).toEqual(["i"]);
});
it("does not resurrect stale originalText left by an older native edit", () => {
  const value = nativeEditContext([{ id: "title", type: "text", x: 0, y: 0, text: "当前标题", originalText: "旧标题" }]);
  expect(value.currentScene[0].text).toBe("当前标题");
});
it('exposes live stock provenance and part ownership without resetting actual geometry or exposing runtime data',()=>{
 const data={autoFlowLibrary:{instanceId:'stock-1',libraryItemId:'document-db'}};
 const result=nativeEditContext([
  {id:'stock-1',type:'rectangle',x:240,y:90,width:80,height:80,customData:data},
  {id:'part-1',type:'ellipse',x:250,y:100,width:60,height:15,customData:data,version:42},
  {id:'removed-part',type:'line',customData:data,isDeleted:true},
  {id:'photo',type:'image',x:10,y:10,fileId:'private-image',customData:{unrelated:'secret'}},
 ]);
 expect(result.libraryInstances).toEqual([{instanceId:'stock-1',libraryItemId:'document-db',anchorId:'stock-1',elementIds:['stock-1','part-1']}]);
 expect(result.currentScene[0].x).toBe(240);
 expect(JSON.stringify(result)).not.toMatch(/removed-part|private-image|secret|version/);
});
it('does not invent an instance anchor that the user already deleted',()=>{
 const result=nativeEditContext([{id:'remaining-part',type:'line',x:30,y:40,
  customData:{autoFlowLibrary:{instanceId:'deleted-anchor',libraryItemId:'stock'}}}]);
 expect(result.libraryInstances?.[0]).toEqual({instanceId:'deleted-anchor',libraryItemId:'stock',elementIds:['remaining-part']});
});
