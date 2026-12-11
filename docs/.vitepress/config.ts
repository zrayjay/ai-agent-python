import { defineConfig } from 'vitepress'

const guide = [
  { text: '这份教程怎么用', link: '/guide/how-to-use' },
  { text: '目标与技术定位', link: '/guide/positioning' },
  { text: '技术组合与服务边界', link: '/guide/stack' },
  { text: '20 周总路线', link: '/guide/roadmap' },
  { text: '每天怎么学', link: '/guide/rhythm' },
]

const stage1 = [
  { text: '第 1 周 · 基础语法', link: '/stage-1/week-01' },
  { text: '第 2 周 · 进阶与面向对象', link: '/stage-1/week-02' },
  { text: '第 3 周 · 工程化与异步', link: '/stage-1/week-03' },
]

const stage2 = [
  { text: '第 4 周 · FastAPI', link: '/stage-2/week-04' },
  { text: '第 5 周 · 数据库与缓存', link: '/stage-2/week-05' },
]

const stage3 = [
  { text: '第 6 周 · 模型调用与对话', link: '/stage-3/week-06' },
  { text: '第 7 周 · 工具调用', link: '/stage-3/week-07' },
]

const stage4 = [
  { text: '第 8 周 · Agent 基础', link: '/stage-4/week-08' },
  { text: '第 9 周 · LangGraph', link: '/stage-4/week-09' },
  { text: '第 10 周 · 记忆与多 Agent', link: '/stage-4/week-10' },
]

const stage5 = [
  { text: '第 11 周 · 文档与 Embedding', link: '/stage-5/week-11' },
  { text: '第 12 周 · 向量检索', link: '/stage-5/week-12' },
  { text: '第 13 周 · RAG 进阶与评测', link: '/stage-5/week-13' },
]

const stage6 = [
  { text: '第 14 周 · MCP', link: '/stage-6/week-14' },
  { text: '第 15 周 · Skills 与工具治理', link: '/stage-6/week-15' },
]

const stage7 = [
  { text: '第 16 周 · 评测与可观测性', link: '/stage-7/week-16' },
  { text: '第 17 周 · 异步任务与可靠性', link: '/stage-7/week-17' },
  { text: '第 18 周 · 部署、安全与成本', link: '/stage-7/week-18' },
]

const stage8 = [
  { text: '第 19 周 · 项目打磨', link: '/stage-8/week-19' },
  { text: '第 20 周 · 简历与面试', link: '/stage-8/week-20' },
]

const portfolio = [
  { text: '三个项目怎么分配', link: '/portfolio/overview' },
  { text: '项目一 · 企业知识库', link: '/portfolio/knowledge-base' },
  { text: '项目二 · 工作流平台', link: '/portfolio/workflow' },
  { text: '项目三 · 个人工作助理', link: '/portfolio/assistant' },
]

const interview = [
  { text: '岗位与简历', link: '/interview/positioning' },
  { text: 'Python', link: '/interview/python' },
  { text: 'FastAPI 与后端', link: '/interview/fastapi' },
  { text: 'LLM 应用', link: '/interview/llm' },
  { text: 'Agent 与 LangGraph', link: '/interview/agent' },
  { text: 'RAG', link: '/interview/rag' },
  { text: 'MCP 与工具安全', link: '/interview/mcp' },
  { text: '生产工程化', link: '/interview/production' },
]

const appendix = [
  { text: '执行原则', link: '/appendix/principles' },
  { text: '术语表', link: '/appendix/glossary' },
  { text: '官方资料', link: '/appendix/resources' },
]

const sidebar = [
  { text: '开始之前', items: guide },
  { text: '阶段一 · Python 基础', items: stage1 },
  { text: '阶段二 · Python 后端', items: stage2 },
  { text: '阶段三 · 大模型应用', items: stage3 },
  { text: '阶段四 · Agent 与 LangGraph', items: stage4 },
  { text: '阶段五 · RAG 知识库', items: stage5 },
  { text: '阶段六 · MCP 与 Skills', items: stage6 },
  { text: '阶段七 · 生产工程化', items: stage7 },
  { text: '阶段八 · 求职', items: stage8 },
  { text: '作品集', items: portfolio },
  { text: '面试题', items: interview },
  { text: '附录', items: appendix },
]

export default defineConfig({
  title: 'AI Agent 全栈教程',
  description:
    '面向已掌握 Vue 3、TypeScript、NestJS 的工程师：20 周补齐 Python 与 AI Agent 工程能力，并对准中国大陆求职。',
  lang: 'zh-CN',
  // 项目页地址是 /ai-agent-python/。本地预览保持根路径，Actions 构建时才加上仓库前缀。
  base: process.env.GITHUB_ACTIONS ? '/ai-agent-python/' : '/',
  titleTemplate: ':title · AI Agent 全栈教程',
  cleanUrls: true,
  lastUpdated: false,
  markdown: {
    lineNumbers: true,
  },
  themeConfig: {
    nav: [
      { text: '路线', link: '/guide/roadmap' },
      { text: '从第 1 周开始', link: '/stage-1/week-01' },
      { text: '作品集', link: '/portfolio/overview' },
      { text: '面试', link: '/interview/positioning' },
      { text: '资料', link: '/appendix/resources' },
    ],
    sidebar,
    outline: { level: [2, 3], label: '本页目录' },
    docFooter: { prev: '上一篇', next: '下一篇' },
    sidebarMenuLabel: '目录',
    returnToTopLabel: '回到顶部',
    darkModeSwitchLabel: '外观',
    lightModeSwitchTitle: '切换到浅色',
    darkModeSwitchTitle: '切换到深色',
    search: { provider: 'local' },
    footer: {
      message: '按当前稳定版官方文档实施。框架 API 变化很快，教程中的代码是教学骨架，接入前核对你安装的版本。',
      copyright: '学习笔记站点，仅供个人按路线执行',
    },
  },
})
