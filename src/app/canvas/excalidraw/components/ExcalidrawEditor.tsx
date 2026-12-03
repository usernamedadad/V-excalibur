"use client";

import { Excalidraw, MainMenu } from "@excalidraw/excalidraw";
import type { ExcalidrawProps } from "@excalidraw/excalidraw/types";

export default function ExcalidrawEditor(props: ExcalidrawProps) {
  // Mount the custom menu with the editor so the SDK can replace its fallback.
  return <Excalidraw {...props}>
    <MainMenu>
      <MainMenu.DefaultItems.LoadScene/>
      <MainMenu.DefaultItems.SaveToActiveFile/>
      {props.UIOptions?.canvasActions?.export !== false && <MainMenu.DefaultItems.Export/>}
      {props.UIOptions?.canvasActions?.saveAsImage !== false && <MainMenu.DefaultItems.SaveAsImage/>}
      <MainMenu.DefaultItems.SearchMenu/>
      <MainMenu.DefaultItems.Help/>
      <MainMenu.DefaultItems.ClearCanvas/>
      <MainMenu.Separator/>
      <MainMenu.Group title="Excalidraw links"><MainMenu.DefaultItems.Socials/></MainMenu.Group>
      <MainMenu.Separator/>
      <MainMenu.DefaultItems.ToggleTheme/>
      <MainMenu.DefaultItems.ChangeCanvasBackground/>
    </MainMenu>
  </Excalidraw>;
}
