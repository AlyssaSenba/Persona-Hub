/**
 * ALC1 MOS Speaking Cards（练习用）。
 *
 * 题目来自用户的《ALC1 MOS Speaking Cards.docx》；只做展示，不录音、不评分。
 * 每个 LS Lesson 4 张卡；card.id 形如 5.1，lesson 为 1–8。
 */

export interface HainanSpeakingCard {
  id: string;
  command: string;
  prompt: string;
  bullets: string[];
}

export interface HainanSpeakingLesson {
  lesson: number;
  command: string;
  focus: string;
  requirement: string;
  cards: HainanSpeakingCard[];
}

export const HAINAN_MOS_SPEAKING: HainanSpeakingLesson[] = [
  {
    lesson: 1,
    command: "Describe",
    focus: "Describing people; critical thinking and effective presenters",
    requirement: "Identify and describe the main characteristics of a person, object, place, or idea. Include relevant details and at least one supporting example.",
    cards: [
      {
        id: "1.1",
        command: "Describe",
        prompt: "Describe a friend you have known for a long time.",
        bullets: ["who the person is and how you met", "their main characteristics", "one example that shows these characteristics"],
      },
      {
        id: "1.2",
        command: "Describe",
        prompt: "Describe someone you know who gives good presentations.",
        bullets: ["who the person is", "what makes them effective when they speak", "one example of a talk or presentation they gave"],
      },
      {
        id: "1.3",
        command: "Describe",
        prompt: "Describe a teacher who helped you learn effectively.",
        bullets: ["who the person is and what they taught", "the characteristics that made them effective", "one example of how they helped you"],
      },
      {
        id: "1.4",
        command: "Describe",
        prompt: "Describe a person you know who thinks carefully before making decisions.",
        bullets: ["who the person is", "how they approach problems and decisions", "one example of a good decision they made"],
      },
    ],
  },
  {
    lesson: 2,
    command: "Describe",
    focus: "Describing materials and objects",
    requirement: "Identify and describe the main characteristics of a person, object, place, or idea. Include relevant details and at least one supporting example.",
    cards: [
      {
        id: "2.1",
        command: "Describe",
        prompt: "Describe a material that people use every day.",
        bullets: ["what it is and what it looks or feels like", "what people use it for", "one example of why it is useful"],
      },
      {
        id: "2.2",
        command: "Describe",
        prompt: "Describe an object that you use in your studies.",
        bullets: ["what it is and what it is made of", "how you use it", "one example of why it is important to you"],
      },
      {
        id: "2.3",
        command: "Describe",
        prompt: "Describe a piece of equipment that is important in your field of study.",
        bullets: ["what it is and what it does", "its main characteristics", "one example of how it is used"],
      },
      {
        id: "2.4",
        command: "Describe",
        prompt: "Describe a natural material and one way people use it.",
        bullets: ["what it is and where it comes from", "its main characteristics", "one example of how people use it"],
      },
    ],
  },
  {
    lesson: 3,
    command: "Express an opinion",
    focus: "State one opinion and support it with reasons and examples",
    requirement: "Clearly state one opinion and support it with at least two reasons and one relevant example. Finish by restating your opinion.",
    cards: [
      {
        id: "3.1",
        command: "Express an opinion",
        prompt: "Some people say that studying with friends is better than studying alone. What is your opinion?",
        bullets: ["state your opinion clearly", "support it with at least two reasons and one example", "finish by restating your opinion"],
      },
      {
        id: "3.2",
        command: "Express an opinion",
        prompt: "Some people think that paper books are better than electronic books for studying. What is your opinion?",
        bullets: ["state your opinion clearly", "support it with at least two reasons and one example", "finish by restating your opinion"],
      },
      {
        id: "3.3",
        command: "Express an opinion",
        prompt: "Some people say that living on campus is the best choice for first-year students. What is your opinion?",
        bullets: ["state your opinion clearly", "support it with at least two reasons and one example", "finish by restating your opinion"],
      },
      {
        id: "3.4",
        command: "Express an opinion",
        prompt: "Some people believe that mobile phones should be switched off during class. What is your opinion?",
        bullets: ["state your opinion clearly", "support it with at least two reasons and one example", "finish by restating your opinion"],
      },
    ],
  },
  {
    lesson: 4,
    command: "Express and respond to different opinions",
    focus: "Explain both sides and justify your own opinion",
    requirement: "Present two different viewpoints on an issue and briefly explain both. State which opinion you agree with and support your choice with one reason and one relevant example. Finish by restating your opinion.",
    cards: [
      {
        id: "4.1",
        command: "Express and respond to different opinions",
        prompt: "Some people think group work is the best way to learn. Others prefer to work alone.",
        bullets: ["briefly explain both viewpoints", "say which opinion you agree with, giving one reason and one example", "finish by restating your opinion"],
      },
      {
        id: "4.2",
        command: "Express and respond to different opinions",
        prompt: "Some people think students should choose a major they find interesting. Others say future jobs matter more.",
        bullets: ["briefly explain both viewpoints", "say which opinion you agree with, giving one reason and one example", "finish by restating your opinion"],
      },
      {
        id: "4.3",
        command: "Express and respond to different opinions",
        prompt: "Some people believe online classes are as effective as classroom lessons. Others disagree.",
        bullets: ["briefly explain both viewpoints", "say which opinion you agree with, giving one reason and one example", "finish by restating your opinion"],
      },
      {
        id: "4.4",
        command: "Express and respond to different opinions",
        prompt: "Some people believe examinations are the fairest way to measure learning. Others believe coursework is fairer.",
        bullets: ["briefly explain both viewpoints", "say which opinion you agree with, giving one reason and one example", "finish by restating your opinion"],
      },
    ],
  },
  {
    lesson: 5,
    command: "Discuss",
    focus: "Present both sides fairly and reach a balanced conclusion",
    requirement: "Present both sides of an issue, such as advantages and disadvantages or different viewpoints. Explain each side with relevant reasons or examples and finish with a balanced or justified conclusion.",
    cards: [
      {
        id: "5.1",
        command: "Discuss",
        prompt: "Discuss the advantages and disadvantages of using artificial intelligence tools for studying.",
        bullets: ["present the advantages, with reasons or examples", "present the disadvantages, with reasons or examples", "finish with a balanced conclusion"],
      },
      {
        id: "5.2",
        command: "Discuss",
        prompt: "Discuss the advantages and disadvantages of part-time jobs for university students.",
        bullets: ["present the advantages, with reasons or examples", "present the disadvantages, with reasons or examples", "finish with a balanced conclusion"],
      },
      {
        id: "5.3",
        command: "Discuss",
        prompt: "Discuss the advantages and disadvantages of using the internet as your main source of information.",
        bullets: ["present the advantages, with reasons or examples", "present the disadvantages, with reasons or examples", "finish with a balanced conclusion"],
      },
      {
        id: "5.4",
        command: "Discuss",
        prompt: "Discuss the advantages and disadvantages of studying in another country.",
        bullets: ["present the advantages, with reasons or examples", "present the disadvantages, with reasons or examples", "finish with a balanced conclusion"],
      },
    ],
  },
  {
    lesson: 6,
    command: "Discuss",
    focus: "Evaluate the issue and explain which position you support",
    requirement: "Present both sides of an issue, such as advantages and disadvantages or different viewpoints. Explain each side with relevant reasons or examples and finish with a balanced or justified conclusion.",
    cards: [
      {
        id: "6.1",
        command: "Discuss",
        prompt: "Discuss the advantages and disadvantages of social media for students.",
        bullets: ["present both sides, with reasons or examples", "evaluate the issue", "explain which position you support and why"],
      },
      {
        id: "6.2",
        command: "Discuss",
        prompt: "Discuss the advantages and disadvantages of travelling by private car in a big city.",
        bullets: ["present both sides, with reasons or examples", "evaluate the issue", "explain which position you support and why"],
      },
      {
        id: "6.3",
        command: "Discuss",
        prompt: "Discuss the advantages and disadvantages of paying for everything without cash.",
        bullets: ["present both sides, with reasons or examples", "evaluate the issue", "explain which position you support and why"],
      },
      {
        id: "6.4",
        command: "Discuss",
        prompt: "Discuss the advantages and disadvantages of using robots to do jobs that people used to do.",
        bullets: ["present both sides, with reasons or examples", "evaluate the issue", "explain which position you support and why"],
      },
    ],
  },
  {
    lesson: 7,
    command: "Compare",
    focus: "Present and compare similarities and differences",
    requirement: "Describe at least one similarity and two differences using appropriate comparative language. Finish with a brief conclusion or preference, where appropriate.",
    cards: [
      {
        id: "7.1",
        command: "Compare",
        prompt: "Compare studying at university with studying at secondary school.",
        bullets: ["describe at least one similarity", "describe at least two differences, using comparative language", "finish with a brief conclusion or preference"],
      },
      {
        id: "7.2",
        command: "Compare",
        prompt: "Compare shopping online with shopping in physical shops.",
        bullets: ["describe at least one similarity", "describe at least two differences, using comparative language", "finish with a brief conclusion or preference"],
      },
      {
        id: "7.3",
        command: "Compare",
        prompt: "Compare living in a big city with living in a small town.",
        bullets: ["describe at least one similarity", "describe at least two differences, using comparative language", "finish with a brief conclusion or preference"],
      },
      {
        id: "7.4",
        command: "Compare",
        prompt: "Compare sending messages with talking face to face.",
        bullets: ["describe at least one similarity", "describe at least two differences, using comparative language", "finish with a brief conclusion or preference"],
      },
    ],
  },
  {
    lesson: 8,
    command: "Explain causes, effects and solutions",
    focus: "Explain cause and effect and suggest solutions",
    requirement: "Explain the causes and effects of an issue and suggest at least one appropriate solution. Organise ideas logically and support explanations with reasons or examples.",
    cards: [
      {
        id: "8.1",
        command: "Explain causes, effects and solutions",
        prompt: "Many students feel stressed during examination periods.",
        bullets: ["explain the main causes", "explain the main effects", "suggest at least one appropriate solution"],
      },
      {
        id: "8.2",
        command: "Explain causes, effects and solutions",
        prompt: "Many people spend too much time on their phones.",
        bullets: ["explain the main causes", "explain the main effects", "suggest at least one appropriate solution"],
      },
      {
        id: "8.3",
        command: "Explain causes, effects and solutions",
        prompt: "Air pollution is a problem in many cities.",
        bullets: ["explain the main causes", "explain the main effects", "suggest at least one appropriate solution"],
      },
      {
        id: "8.4",
        command: "Explain causes, effects and solutions",
        prompt: "Many students find it difficult to manage their time at university.",
        bullets: ["explain the main causes", "explain the main effects", "suggest at least one appropriate solution"],
      },
    ],
  },
];
