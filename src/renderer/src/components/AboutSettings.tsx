import { ExternalLink } from './language/ExternalLink';

interface Credit {
  name: string;
  license: string;
  use: string;
  href: string;
  licenseHref?: string;
}

const CREDITS: Credit[] = [
  {
    name: 'OpenJLPT',
    license: 'CC BY-SA 4.0',
    use: '日语 N5 674 词、84 个 N5 汉字、280 个 N5–N3 语法点；日文例句与振假名',
    href: 'https://github.com/evanclan/OpenJLPT',
    licenseHref: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
  {
    name: 'Tatoeba',
    license: 'CC BY 2.0 FR（部分 CC0）',
    use: '日语例句的日文原文（经 OpenJLPT 引入）；中文译文为本项目 AI 初译',
    href: 'https://tatoeba.org/',
    licenseHref: 'https://creativecommons.org/licenses/by/2.0/fr/',
  },
  {
    name: 'Japanese-Chinese-thesaurus',
    license: 'Unlicense（公有领域）',
    use: '日语词义与部分语法中文解释',
    href: 'https://github.com/lxl66566/Japanese-Chinese-thesaurus',
    licenseHref: 'https://unlicense.org/',
  },
  {
    name: 'Kanjium',
    license: 'CC BY-SA 4.0',
    use: '只用维基词频给 N5 词条排序；频次数值不随应用分发',
    href: 'https://github.com/mifunetoshiro/kanjium',
    licenseHref: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
  {
    name: 'JMdict',
    license: 'CC BY-SA 4.0',
    use: 'OpenJLPT 词条中的英文释义/词性包含源自 JMdict 的内容；未直接再分发原文件',
    href: 'https://www.edrdg.org/jmdict/j_jmdict.html',
    licenseHref: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
  {
    name: '雅思词汇',
    license: 'MIT',
    use: '雅思 1,625 词（hefengxian/ielts-vocabulary，含 11 个主题分类）',
    href: 'https://github.com/hefengxian/ielts-vocabulary',
  },
  {
    name: '英语音标',
    license: 'MIT',
    use: '雅思词表的美式音标（open-dict-data/ipa-dict）',
    href: 'https://github.com/open-dict-data/ipa-dict',
  },
  {
    name: 'Academic Phrasebank',
    license: 'University of Manchester 版权，个人学习用途',
    use: '52 条学术句式；不是官网原句，如再分发/商用请先取得授权',
    href: 'https://www.phrasebank.manchester.ac.uk/',
  },
  {
    name: 'CodeMirror',
    license: 'MIT',
    use: '写作模块的 Markdown/纯文本编辑器',
    href: 'https://codemirror.net/',
  },
  {
    name: 'FullCalendar',
    license: 'MIT',
    use: '日历的月/周/日/列表视图（标准版）',
    href: 'https://fullcalendar.io/',
  },
];

export function AboutSettings() {
  return (
    <section className="form-section about-settings">
      <h3>关于 AI伙伴</h3>
      <p className="hint">
        一个住在本机的 AI 伙伴：聊天、记忆、专注、日程、日历、外语、写作。数据默认只保存在本机；
        API Key 不写入设置、不写日志，请求只发给你配置的模型服务。
      </p>

      <div className="about-privacy">
        <strong>本地优先</strong>
        <p>
          聊天记录、记忆卡片、词卡/复习进度、写作正文都在本机数据目录。卸载或清空数据前请先备份；
          备份与导出不包含 API Key。
        </p>
      </div>

      <h4>第三方数据与许可</h4>
      <p className="hint">
        下列内容保留各自许可与署名。日语中文释义、例句翻译、语法解释和主题标签中有 AI
        初译（DeepSeek，构建时生成），已标“待校对”；2026-11-26 抽查修正过明显错误，但仍不是全量人工审校，请不要当权威资料。
      </p>
      <ul className="about-credits">
        {CREDITS.map((credit) => (
          <li key={credit.name}>
            <div className="about-credit-head">
              <strong>{credit.name}</strong>
              <span>{credit.license}</span>
            </div>
            <p>{credit.use}</p>
            <div className="about-credit-links">
              <ExternalLink href={credit.href}>来源</ExternalLink>
              {credit.licenseHref ? (
                <ExternalLink href={credit.licenseHref}>许可</ExternalLink>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <h4>AI 初译说明</h4>
      <p className="hint">
        日语 N5：97 条中文词义、664 条例句中文、218 条语法中文、674 个主题标签由 DeepSeek
        在构建时补译；日文原句和 OpenJLPT 数据未被改写。JLPT 官方 2010 年后不发布词表/语法表，
        N5–N3 分级只是社区整理的近似参考。
      </p>
      <p className="hint">
        完整许可见应用资源里的 <code>THIRD_PARTY_NOTICES.md</code>
        （仓库根目录同名文件）。应用代码本身未选择开源许可证。
      </p>
    </section>
  );
}
