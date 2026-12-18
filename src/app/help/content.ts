import { Cable, BookOpen, FolderOpen, HelpCircle, Layers, LibraryBig, MousePointer2, Palette, Paperclip, PenLine, FilePenLine, SlidersHorizontal } from 'lucide-react';

// Navigation metadata is also used by the home-page documentation preview.
// Article bodies live under app/docs so they are not bundled into the home menu.
export function guideSections(en: boolean) {
  return [
    { id: 'overview', group: 0, aliases: [], icon: BookOpen, title: en ? 'About the workspace' : '认识工作台' },
    { id: 'start', group: 0, aliases: [], icon: MousePointer2, title: en ? 'Your first drawing' : '画第一张图' },
    { id: 'prompt', group: 0, aliases: [], icon: PenLine, title: en ? 'Writing prompts' : '提示词怎么写' },
    { id: 'editing', group: 1, aliases: ['results'], icon: Layers, title: en ? 'Editing and checking' : '修改与校对' },
    { id: 'materials', group: 1, aliases: [], icon: LibraryBig, title: en ? 'Reusable assets' : '素材库与复用' },
    { id: 'attachments', group: 1, aliases: ['images'], icon: Paperclip, title: en ? 'Images and references' : '图片与参考资料' },
    { id: 'documents', group: 1, aliases: [], icon: FilePenLine, title: en ? 'Document layout' : '原文手绘排版' },
    { id: 'appearance', group: 1, aliases: [], icon: Palette, title: en ? 'Appearance and animation' : '风格与动画效果' },
    { id: 'mcp', group: 1, aliases: [], icon: Cable, title: en ? 'Drawing with MCP' : '用 MCP 画图' },
    { id: 'model', group: 2, aliases: ['thinking', 'allowance'], icon: SlidersHorizontal, title: en ? 'Models and preferences' : '模型与绘图偏好' },
    { id: 'storage', group: 2, aliases: [], icon: FolderOpen, title: en ? 'Saving and exporting' : '保存与导出' },
    { id: 'faq', group: 2, aliases: [], icon: HelpCircle, title: en ? 'Common questions' : '常见问题' },
  ];
}
