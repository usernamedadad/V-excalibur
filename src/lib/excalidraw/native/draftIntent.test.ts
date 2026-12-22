import {expect,it} from 'vitest';
import {requestsIndependentDraft} from './draftIntent';

it.each([
  '再画一张展示收据识别的架构图','然后帮我另外画一张海绵宝宝','再帮我画一个订单状态图','再来一张城市夜景',
  '请画一张新的流程图，讲物流。','新图：投票系统','画另一张图，主题是文档分类','新建草图展示两个阶段',
  'Draw another map of the world.','Please create a separate system architecture diagram for receipt OCR.',
  'Draw a new, unrelated diagram, this time about C.','Could you start a fresh whiteboard?',
  'Generate a different flowchart showing approval steps.', '我想让你再画一张图', 'New diagram: show the refund path.',
])('new draft: %s',p=>expect(requestsIndependentDraft(p)).toBe(true));

it.each([
  '修改这张图的标题','再画一条箭头连接这两个盒子','再画一个新的节点','请再画一张卡片','再画一个小图标',
  '在这张图上再画一张示意图','不要再画一张新图，把原图改成蓝色','把标题改成“再画一张图”',
  '重新画右边的框','重新画一下这个流程图','添加另一个区域','画出这两个节点的连接',
  'Add a new node to this flowchart.', 'Draw another node.', 'Draw a new diagram node for the database.',
  'Draw another flowchart inside the existing diagram.', 'Do not create a new diagram.', 'Rename the title to “Create a new diagram”.',
  'Make this diagram a little more compact.', 'Redraw the selected box.', 'Add one more arrow.',
])('leave semantic/selection editing intact: %s',p=>expect(requestsIndependentDraft(p)).toBe(false));
