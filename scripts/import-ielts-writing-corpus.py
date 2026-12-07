"""把三份雅思写作讲义解析成 data/ielts-writing/corpus.json。

本地一次性工具，不属于服务端运行时；需要 Python 3.10+ 和 python-docx：

    python scripts/import-ielts-writing-corpus.py --source "D:\\讲义\\雅思" \
        --out data/ielts-writing/corpus.json

源文件固定为：
    Writing handouts-p主题观点-2.docx   话题观点
    2.大作文话题词.docx                 话题词
    3.大作文基础词汇.docx               功能句

讲义内容只在生成时读取；生成出的 corpus.json 属于本机私有数据，不要提交。
"""

import argparse
import datetime
import json
import os
import re

from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph

TOPICS = [
    ("education", "Education", "教育", [
        ["Role & Function", "Content of education"],
        ["Traditional viewpoint", "Modern viewpoint", "Academic subjects", "Non-academic subjects",
         "Theoretical subjects", "Practical subjects", "Extra-curricular activities (=non-academic subjects)"],
        [],
    ]),
    ("crime", "Crime & Punishment", "犯罪与惩罚", [
        ["Causes of crime", "Possible solutions", "Other methods of punishment", "Possible weaknesses", "Youth crimes"],
        ["Economic factors", "Moral factors", "Emotional factors", "Strict punishment / enforcement of the law", "Rehabilitation",
         "Prison", "Rehabilitation", "Lack of parental care and guidance 指导", "Increasing negative influences in the surrounding environment"],
        ["Job training", "re-education"],
    ]),
    ("science", "Science & Human Life", "科技与人类生活", [
        ["Products of technology", "Negative effects of modern technology"],
        ["Communication tools", "Transportation tools", "Mechanization and automation", "High-tech entertainment tools",
         "Affect privacy", "Accelerate the pace of human life", "Reduce the need for labor",
         "Over dependence on high-tech tools encourages unhealthy lifestyles", "Restrict human creativity and imagination",
         "Contribute to the deterioration of basis skills",
         "Reduced face –to-face interaction /communication",
         "Introduce unnatural /artificial /synthetic /chemical elements into the human body and the environment",
         "Loss of traditional culture"],
        [],
    ]),
    ("progress", "Progress & Development", "进步与发展", [
        ["Background", "Cultural exchanges benefits", "Business exchanges advantages", "Cultural exchange shortcomings", "Business exchanges drawbacks", "Changes in Ways of Thinking & Lifestyles"],
        ["Globalization", "Modernization", "The individual", "The country", "The world",
         "Deterioration of traditional culture", "Homogenization of cultures",
         "Large international corporations have greater investment and scale", "The exploitation of local people and resources by foreign companies",
         "Traditional values", "Modern values", "Shortcomings"],
        [],
    ]),
    ("media", "Mass Media", "大众媒体", [
        ["Role and function", "Reliability of the news media", "Negative elements in the media", "Control of media content"],
        ["The news media (newspapers and magazines)", "The entertainment media (movies/TV programs)", "Media corporations (BBC, CNN) are profit oriented",
         "Reporters and journalists are human beings", "Unhealthy content", "Harmful content", "Agree", "Disagree"],
        [],
    ]),
    ("environment", "Environmental Problems", "环境问题", [
        ["Common environmental issues", "Possible solutions", "Responsibility for environmental problems"],
        ["Global warming/ climate change", "Scarcity of resources", "The government", "The individual", "World", "Local government"],
        ["Causes", "Types of resources"],
    ]),
    ("government", "Government Spending", "政府支出重点", [
        ["Background", "Areas of spending"],
        ["Healthcare", "Education", "Material needs", "Spiritual needs"],
        ["Entertainment", "Art", "Culture"],
    ]),
]

TOPIC_ALIASES = {
    "education": ["education"],
    "crime": ["crime and punishment", "crime & punishment"],
    "science": ["science & human life", "science and human life"],
    "progress": ["progress and development", "progress & development"],
    "media": ["mass media"],
    "environment": ["environmental problems"],
    "government": ["governments emphasis", "government spending"],
}


def norm(text: str) -> str:
    text = text.strip().lower()
    text = re.sub(r"[\u4e00-\u9fff]+", " ", text)
    text = re.sub(r"[^a-z0-9& ]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def strip_marks(text: str) -> str:
    text = text.strip()
    text = re.sub(r"^[①②③④⑤⑥⑦⑧⑨⑩]\s*", "", text)
    text = re.sub(r"^\d+\s*[。.)°]\s*", "", text)
    text = re.sub(r"^[a-zA-Z]\)\s*", "", text)
    text = re.sub(r"^→\s*", "", text)
    return text.strip()


def clean_heading(text: str, keep_suffix: bool = False) -> str:
    t = strip_marks(text)
    if keep_suffix:
        t = t.replace("→", "—")
    elif "→" in t:
        t = t.split("→")[0]
    t = re.sub(r"[\u4e00-\u9fff]+", " ", t)
    t = re.sub(r"\s+", " ", t).strip(" .;:，。；：")
    t = re.sub(r"\s*—\s*", " — ", t)
    return t


def is_point(text: str) -> bool:
    t = text.strip()
    if t.startswith("→"):
        return True
    if re.match(r"^\d+\s*[。.)°]", t) and "→" in t:
        return True
    if re.match(r"^[①②③④⑤]", t):
        return True
    if re.match(r"^[a-zA-Z]\)\s*", t):
        return True
    if t.startswith("("):
        return True
    return False


def heading_match(text: str, candidates: list[str], split_arrow: bool = False) -> int | None:
    t = strip_marks(text)
    if split_arrow and "→" in t:
        t = t.split("→")[0]
    n = norm(t)
    for idx, cand in enumerate(candidates):
        c = norm(cand)
        if c and n == c:
            return idx
    return None


def build_topics(path: str):
    doc = Document(path)
    topics = []
    current = None
    l1 = None
    l2 = None
    l3 = None
    last_block = None
    next_topic = 0
    for block in iter_blocks(doc):
        if not isinstance(block, Paragraph):
            continue
        text = block.text.strip()
        if not text or text == "Potential ideas for common topics":
            continue
        # topic? 按讲义里的出现顺序逐个认，避免把政府支出里的 “Education” 小节当成新话题
        topic_hit = None
        if next_topic < len(TOPICS):
            spec = TOPICS[next_topic]
            n = norm(text)
            if any(n == alias or n.startswith(alias + " ") for alias in TOPIC_ALIASES[spec[0]]):
                topic_hit = spec
                next_topic += 1
        if topic_hit:
            current = {"id": topic_hit[0], "title": topic_hit[1], "titleZh": topic_hit[2], "blocks": []}
            topics.append(current)
            l1 = l2 = l3 = None
            last_block = None
            continue
        if current is None:
            continue
        spec = next(s for s in TOPICS if s[0] == current["id"])
        l1_cands, l2_cands, l3_cands = spec[3][0], spec[3][1], spec[3][2]
        matched = False
        if heading_match(text, l3_cands, True) is not None:
            l3 = strip_marks(text)
            last_block = {"kind": "heading", "level": 3, "text": clean_heading(text)}
            current["blocks"].append(last_block)
            matched = True
        elif heading_match(text, l2_cands, True) is not None:
            l2 = strip_marks(text)
            l3 = None
            last_block = {"kind": "heading", "level": 2, "text": clean_heading(text)}
            current["blocks"].append(last_block)
            matched = True
        elif heading_match(text, l1_cands) is not None:
            l1 = strip_marks(text)
            l2 = l3 = None
            last_block = {"kind": "heading", "level": 1, "text": clean_heading(text, True)}
            current["blocks"].append(last_block)
            matched = True
        if matched:
            continue
        if is_point(text):
            body = strip_marks(text)
            if body.startswith("(") and last_block is not None and last_block["kind"] == "point":
                last_block["text"] = f"{last_block['text']} {body}"
            else:
                level = 4 if l3 else 3 if l2 else 2 if l1 else 1
                last_block = {"kind": "point", "level": level, "text": body}
                current["blocks"].append(last_block)
            continue
        # unknown heading / note: keep as a point with a label marker
        level = 4 if l3 else 3 if l2 else 2 if l1 else 1
        last_block = {"kind": "point", "level": level, "text": strip_marks(text), "loose": True}
        current["blocks"].append(last_block)
    return topics


def iter_blocks(doc):
    from docx.oxml.ns import qn as _qn
    for child in doc.element.body.iterchildren():
        if child.tag == _qn("w:p"):
            yield Paragraph(child, doc)
        elif child.tag == _qn("w:tbl"):
            yield Table(child, doc)


CATEGORY_IDS = {
    "政府类": ("government", "Government"),
    "艺术类": ("arts", "Arts"),
    "犯罪类": ("crime", "Crime"),
    "教育类": ("education", "Education"),
    "工作类": ("work", "Work"),
    "媒体类": ("media", "Media"),
    "旅游类": ("travel", "Travel"),
    "环境类": ("environment", "Environment"),
    "科技类": ("technology", "Technology"),
    "健康类": ("health", "Health"),
    "社会类": ("society", "Society"),
    "文化类": ("culture", "Culture"),
    "动物类": ("animals", "Animals"),
}


def build_words(path: str):
    doc = Document(path)
    words = []
    table = doc.tables[0]
    seen = set()
    category = None
    category_label = ""
    for row in table.rows:
        cells = [c.text.strip() for c in row.cells]
        if not cells or not any(cells):
            continue
        first = cells[0]
        second = cells[1] if len(cells) > 1 else ""
        if first.endswith("类"):
            category = CATEGORY_IDS.get(first.strip())
            category_label = first.strip()
            continue
        if not category:
            continue
        en = second.strip()
        zh = cells[2].strip() if len(cells) > 2 else ""
        if not en or not zh:
            continue
        key = (category[0], en.lower(), zh)
        if key in seen:
            continue
        seen.add(key)
        words.append({
            "id": f"w-{category[0]}-{len([w for w in words if w['categoryId'] == category[0]]) + 1:02d}",
            "categoryId": category[0],
            "category": category[1],
            "categoryZh": category_label,
            "en": en,
            "zh": zh,
        })
    return words


FN_OVERRIDE = {
    "大量的": ("数量", "Expressing quantity"),
    "给，提供": ("给 / 提供", "Giving and providing"),
    "取决于": ("取决于", "Depends on"),
    "面临，面对问题，机会": ("面临 / 面对", "Facing problems"),
    "应对，解决问题": ("应对 / 解决问题", "Dealing with problems"),
    "drive:处于..原因，带动": ("原因 / 推动", "Causes and drives"),
    "影响": ("影响", "Influence"),
    "有害处、有好处": ("利与弊", "Advantages and disadvantages"),
    "重要": ("重要", "Importance"),
    "了解，知道，不了解": ("了解 / 知道", "Understanding"),
    "选择，考虑": ("选择 / 考虑", "Choosing"),
    "introduce": ("引入 / 推出", "Introducing"),
    "适应、适合": ("适应 / 适合", "Adapting"),
    "获得": ("获得", "Obtaining"),
    "常见现象": ("常见现象", "Common practice"),
    "...事情，现象已经非常常见了": ("常见现象", "Common practice"),
    "随时了解，知道，跟上步伐": ("跟上变化", "Keeping up"),
    "让人做什么，不让人做什么": ("让人做 / 不让人做", "Making people do"),
    "众所周知，毫无疑问，不可否认": ("众所周知 / 不可否认", "Common ground"),
    "有没有必要做什么": ("必要性", "Necessity"),
    "关心、担心、担忧": ("担忧 / 警告", "Warning"),
    "引起关注，敲响警钟，对... 警告，让... 有所行动": ("引起关注 / 警告", "Raising alarm"),
    "最... 表最高级概念": ("最高级", "Superlatives"),
    "应该，义务必须做": ("应该 / 义务", "Obligation"),
    "生存、生活，追求什么样的生活": ("生活 / 生计", "Living"),
    "suffer不好的事情": ("遭受", "Suffering"),
    "有没有钱，把钱用于什么方面": ("资金投入", "Funding"),
    "各种各样的": ("各种各样", "Variety"),
    "满足... 需要，达到要求": ("满足需求", "Meeting needs"),
    "做... 从事...": ("从事 / 执行", "Carrying out"),
    "为了做...": ("目的", "Purpose"),
    "当... 时候": ("时间 / 情境", "Time and condition"),
    "行动": ("行动", "Action"),
    "产生好的，不好的效果": ("结果", "Outcomes"),
    "缺乏": ("缺乏", "Lack"),
    "支持，欢迎": ("支持 / 欢迎", "Support"),
    "起到...作用": ("起作用", "Serving as"),
}


def clean_fn_title(raw: str) -> tuple[str, str]:
    cleaned = re.sub(r"※.*$", "", raw).strip()
    key = cleaned.lower()
    for k, v in FN_OVERRIDE.items():
        if key.startswith(k.lower()):
            return v
    t = re.split(r"[:：]", cleaned)[0].strip()
    t = re.sub(r"[/／].*表达$", "", t).strip()
    key = t.lower()
    for k, v in FN_OVERRIDE.items():
        if key.startswith(k.lower()):
            return v
    return (t or raw.strip(), "")


def dedupe_cells(cells):
    out = []
    for c in cells:
        c = re.sub(r"\s+", " ", c).strip()
        if not c:
            out.append("")
            continue
        if out and out[-1] == c:
            continue
        out.append(c)
    return out


def build_patterns(path: str):
    doc = Document(path)
    patterns = []
    seen = set()
    last_para = ""
    current_title = None
    idx = 0
    for block in iter_blocks(doc):
        if isinstance(block, Paragraph):
            t = block.text.strip()
            if t:
                last_para = t
            continue
        rows = block.rows
        if not rows:
            continue
        header = dedupe_cells([c.text.strip() for c in rows[0].cells])
        title_raw = header[0] if header else ""
        labels = header[1:]
        if title_raw in ("表达", "结构", "句型", "词组") and last_para:
            title_raw = last_para
        fn_zh, fn_en = clean_fn_title(title_raw)
        for row in rows[1:]:
            cells = dedupe_cells([c.text.strip() for c in row.cells])
            cells = [c for c in cells if c]
            if not cells:
                continue
            if cells[0] == "表达":
                continue
            pattern = cells[0]
            values = cells[1:]
            usage = ""
            example = ""
            meaning = ""
            note = ""
            for i, label in enumerate(labels):
                value = values[i] if i < len(values) else ""
                if not value:
                    continue
                if "例" in label:
                    example = value
                elif "含义" in label or "翻译" in label:
                    meaning = value
                elif "备注" in label:
                    note = value
                elif "用法" in label:
                    usage = value
                else:
                    usage = (usage + " " + value).strip()
            if not usage and meaning:
                usage = meaning
            key = (fn_zh, pattern.lower())
            if key in seen:
                continue
            seen.add(key)
            idx += 1
            patterns.append({
                "id": f"p-{idx:03d}",
                "fnZh": fn_zh,
                "fn": fn_en,
                "pattern": pattern,
                "usage": usage,
                "example": example,
                **({"note": note} if note else {}),
            })
    return patterns


def main():
    parser = argparse.ArgumentParser(description="把雅思写作讲义解析成 corpus.json")
    parser.add_argument("--source", required=True, help="三份 docx 所在目录")
    parser.add_argument(
        "--out",
        default=os.path.join("data", "ielts-writing", "corpus.json"),
        help="输出 corpus.json 路径（默认 data/ielts-writing/corpus.json）",
    )
    args = parser.parse_args()
    src = os.path.abspath(args.source)
    out = os.path.abspath(args.out)
    topics = build_topics(os.path.join(src, "Writing handouts-p主题观点-2.docx"))
    words = build_words(os.path.join(src, "2.大作文话题词.docx"))
    patterns = build_patterns(os.path.join(src, "3.大作文基础词汇.docx"))
    corpus = {
        "version": 1,
        "source": "个人讲义：Writing handouts / 大作文话题词 / 大作文基础词汇",
        "updatedAt": datetime.datetime.now(datetime.timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z"),
        "topics": topics,
        "words": words,
        "patterns": patterns,
    }
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(corpus, fh, ensure_ascii=False, indent=1)
    print(f"wrote {out}")
    print(f"topics={len(topics)} words={len(words)} patterns={len(patterns)}")
    for t in topics:
        points = sum(1 for b in t["blocks"] if b["kind"] == "point")
        print(f"  {t['id']}: {points} points")


if __name__ == "__main__":
    main()





