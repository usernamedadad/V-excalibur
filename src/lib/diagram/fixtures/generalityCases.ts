import type { GenerationFixture } from "./types";

export interface GeneralityFixture extends GenerationFixture {
  domain: string;
}

export const generalityFixtures: GeneralityFixture[] = [
  fixture("clinical-trial", "flowchart", "医疗研究", "展示一项临床试验从受试者筛选到数据锁库的完整流程", ["筛选", "知情同意", "随机分组", "随访", "数据锁库"], [["筛选", "知情同意"], ["知情同意", "随机分组"], ["随访", "数据锁库"]]),
  fixture("museum-conservation", "swimlane", "文物保护", "按策展、修复和运输团队展示文物借展与修复协作", ["策展", "修复", "运输", "状态检查"], [["状态检查", "修复"], ["修复", "运输"]]),
  fixture("semiconductor-yield", "data-pipeline", "半导体制造", "画出晶圆检测数据如何进入缺陷分类和良率分析", ["晶圆检测", "缺陷分类", "良率分析"], [["晶圆检测", "缺陷分类"], ["缺陷分类", "良率分析"]]),
  fixture("emergency-command", "architecture", "城市应急", "绘制城市突发事件指挥系统及现场、调度和公众通知之间的关系", ["现场", "调度", "指挥", "公众通知"], [["现场", "调度"], ["调度", "指挥"], ["指挥", "公众通知"]]),
  fixture("contract-review", "flowchart", "法律服务", "解释合同从条款识别、风险审查到签署归档的过程", ["条款识别", "风险审查", "签署", "归档"], [["条款识别", "风险审查"], ["风险审查", "签署"], ["签署", "归档"]]),
  fixture("cold-chain", "architecture", "冷链物流", "展示冷链运输中的仓库、车辆、传感器、告警和追溯平台", ["仓库", "车辆", "传感器", "告警", "追溯"], [["传感器", "告警"], ["告警", "追溯"]]),
  fixture("telescope-data", "data-flow", "天文学", "展示望远镜观测数据从采集、校准到天体目录发布的数据流", ["采集", "校准", "天体目录", "发布"], [["采集", "校准"], ["校准", "天体目录"], ["天体目录", "发布"]]),
  fixture("matchmaking", "sequence", "游戏服务", "展示玩家进入匹配队列直到游戏房间创建的交互顺序", ["玩家", "匹配队列", "房间"], [["玩家", "匹配队列"], ["匹配队列", "房间"]]),
  fixture("course-registration", "er", "高等教育", "建立学生、课程、教师、班次和选课记录的实体关系", ["学生", "课程", "教师", "选课记录"], [["学生", "选课记录"], ["课程", "选课记录"], ["教师", "课程"]]),
  fixture("microgrid", "network", "新能源", "绘制园区微电网中光伏、储能、负载、电网和能量管理系统的拓扑", ["光伏", "储能", "负载", "电网", "能量管理"], [["光伏", "能量管理"], ["储能", "能量管理"], ["电网", "能量管理"]]),
  fixture("film-production", "swimlane", "影视制作", "按编剧、制片、拍摄和后期团队梳理一支短片的制作流程", ["编剧", "制片", "拍摄", "后期"], [["编剧", "制片"], ["制片", "拍摄"], ["拍摄", "后期"]]),
  fixture("sample-lifecycle", "state", "生命科学", "描述实验样本从接收、处理、检测到销毁或长期保存的状态变化", ["接收", "处理", "检测", "销毁", "保存"], [["接收", "处理"], ["处理", "检测"], ["检测", "销毁"], ["检测", "保存"]]),
];

function fixture(
  id: string,
  kind: GeneralityFixture["kind"],
  domain: string,
  prompt: string,
  requiredConcepts: string[],
  requiredRelations: [string, string][],
): GeneralityFixture {
  return { id, kind, domain, locale: "zh", prompt, requiredConcepts, requiredRelations, maxNodes: 25 };
}
