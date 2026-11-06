/**
 * 日语 JLPT N5 小样（60 词）。
 *
 * 只收常见、读音稳定的词；罗马音用平文式（Hepburn），长音写作 ou/uu，
 * 不标声调。释义是中文，方便中文用户先建立“词形 → 意思”的对应。
 * 不是完整 N5 词表，完整词表可以用导入功能添加。
 */
export interface JapaneseWord {
  /** 汉字写法；没有汉字时与假名相同。 */
  kanji: string;
  kana: string;
  romaji: string;
  meaning: string;
}

export const JA_N5_WORDS: JapaneseWord[] = [
  { kanji: '私', kana: 'わたし', romaji: 'watashi', meaning: '我' },
  { kanji: 'あなた', kana: 'あなた', romaji: 'anata', meaning: '你' },
  { kanji: '人', kana: 'ひと', romaji: 'hito', meaning: '人' },
  { kanji: '学生', kana: 'がくせい', romaji: 'gakusei', meaning: '学生' },
  { kanji: '先生', kana: 'せんせい', romaji: 'sensei', meaning: '老师' },
  { kanji: '学校', kana: 'がっこう', romaji: 'gakkou', meaning: '学校' },
  { kanji: '友達', kana: 'ともだち', romaji: 'tomodachi', meaning: '朋友' },
  { kanji: '家族', kana: 'かぞく', romaji: 'kazoku', meaning: '家人；家庭' },
  { kanji: '家', kana: 'いえ', romaji: 'ie', meaning: '家；房子' },
  { kanji: '部屋', kana: 'へや', romaji: 'heya', meaning: '房间' },
  { kanji: '水', kana: 'みず', romaji: 'mizu', meaning: '水' },
  { kanji: 'お茶', kana: 'おちゃ', romaji: 'ocha', meaning: '茶' },
  { kanji: 'ご飯', kana: 'ごはん', romaji: 'gohan', meaning: '米饭；饭' },
  { kanji: '肉', kana: 'にく', romaji: 'niku', meaning: '肉' },
  { kanji: '魚', kana: 'さかな', romaji: 'sakana', meaning: '鱼' },
  { kanji: '野菜', kana: 'やさい', romaji: 'yasai', meaning: '蔬菜' },
  { kanji: '食べる', kana: 'たべる', romaji: 'taberu', meaning: '吃' },
  { kanji: '飲む', kana: 'のむ', romaji: 'nomu', meaning: '喝' },
  { kanji: '見る', kana: 'みる', romaji: 'miru', meaning: '看' },
  { kanji: '聞く', kana: 'きく', romaji: 'kiku', meaning: '听；问' },
  { kanji: '話す', kana: 'はなす', romaji: 'hanasu', meaning: '说；交谈' },
  { kanji: '読む', kana: 'よむ', romaji: 'yomu', meaning: '读' },
  { kanji: '書く', kana: 'かく', romaji: 'kaku', meaning: '写' },
  { kanji: '行く', kana: 'いく', romaji: 'iku', meaning: '去' },
  { kanji: '来る', kana: 'くる', romaji: 'kuru', meaning: '来' },
  { kanji: '帰る', kana: 'かえる', romaji: 'kaeru', meaning: '回去；回家' },
  { kanji: '買う', kana: 'かう', romaji: 'kau', meaning: '买' },
  { kanji: '待つ', kana: 'まつ', romaji: 'matsu', meaning: '等；等待' },
  { kanji: '休む', kana: 'やすむ', romaji: 'yasumu', meaning: '休息；请假' },
  { kanji: '起きる', kana: 'おきる', romaji: 'okiru', meaning: '起床；起来' },
  { kanji: '寝る', kana: 'ねる', romaji: 'neru', meaning: '睡觉' },
  { kanji: '働く', kana: 'はたらく', romaji: 'hataraku', meaning: '工作' },
  { kanji: '勉強する', kana: 'べんきょうする', romaji: 'benkyousuru', meaning: '学习' },
  { kanji: '今日', kana: 'きょう', romaji: 'kyou', meaning: '今天' },
  { kanji: '明日', kana: 'あした', romaji: 'ashita', meaning: '明天' },
  { kanji: '昨日', kana: 'きのう', romaji: 'kinou', meaning: '昨天' },
  { kanji: '朝', kana: 'あさ', romaji: 'asa', meaning: '早上' },
  { kanji: '昼', kana: 'ひる', romaji: 'hiru', meaning: '中午；白天' },
  { kanji: '夜', kana: 'よる', romaji: 'yoru', meaning: '晚上；夜里' },
  { kanji: '時間', kana: 'じかん', romaji: 'jikan', meaning: '时间' },
  { kanji: '今', kana: 'いま', romaji: 'ima', meaning: '现在' },
  { kanji: '月曜日', kana: 'げつようび', romaji: 'getsuyoubi', meaning: '星期一' },
  { kanji: '天気', kana: 'てんき', romaji: 'tenki', meaning: '天气' },
  { kanji: '雨', kana: 'あめ', romaji: 'ame', meaning: '雨' },
  { kanji: '電車', kana: 'でんしゃ', romaji: 'densha', meaning: '电车' },
  { kanji: '店', kana: 'みせ', romaji: 'mise', meaning: '商店；店' },
  { kanji: 'お金', kana: 'おかね', romaji: 'okane', meaning: '钱' },
  { kanji: '大きい', kana: 'おおきい', romaji: 'ookii', meaning: '大的' },
  { kanji: '小さい', kana: 'ちいさい', romaji: 'chiisai', meaning: '小的' },
  { kanji: '新しい', kana: 'あたらしい', romaji: 'atarashii', meaning: '新的' },
  { kanji: '古い', kana: 'ふるい', romaji: 'furui', meaning: '旧的' },
  { kanji: '好き', kana: 'すき', romaji: 'suki', meaning: '喜欢' },
  { kanji: '大丈夫', kana: 'だいじょうぶ', romaji: 'daijoubu', meaning: '没关系；不要紧' },
  { kanji: 'ありがとう', kana: 'ありがとう', romaji: 'arigatou', meaning: '谢谢' },
  { kanji: 'こんにちは', kana: 'こんにちは', romaji: 'konnichiwa', meaning: '你好' },
  { kanji: 'さようなら', kana: 'さようなら', romaji: 'sayounara', meaning: '再见' },
  { kanji: 'はい', kana: 'はい', romaji: 'hai', meaning: '是；好' },
  { kanji: 'いいえ', kana: 'いいえ', romaji: 'iie', meaning: '不；不是' },
  { kanji: '名前', kana: 'なまえ', romaji: 'namae', meaning: '名字' },
  { kanji: '日本', kana: 'にほん', romaji: 'nihon', meaning: '日本' },
];
