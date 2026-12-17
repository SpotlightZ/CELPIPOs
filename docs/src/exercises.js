'use strict';
// These are original, short practice sets. Only personal additions go into the synced records.
const exerciseTypes = {
  listening: ['问题解决', '日常对话', '信息获取', '新闻报道', '讨论与决策', '观点理解'],
  reading: ['读信与回信', '图表应用', '信息匹配', '观点理解'],
};
const quizSkills = Object.keys(exerciseTypes);
function example(skill, part, title, material, items) {
  return {
    id: 'sample-' + skill + '-' + part,
    skill,
    type: exerciseTypes[skill][part - 1],
    title,
    material,
    source: 'ai',
    questions: items.map(([prompt, options, answer, explanation]) => ({
      prompt,
      options,
      answer,
      explanation,
    })),
  };
}
const samples = [
  example(
    'listening',
    1,
    'The Last Box',
    'Hi Maya, it’s Chris from the moving company. The truck is already at your new building. We have a little problem with the last box. It won’t fit through the narrow door to the freight elevator. We could take the stairs, but there’s glass inside and I’d rather not risk it. The building manager has offered to lend us two smaller crates. Could you meet us in the lobby with the key to the box? We’ll pack everything again downstairs. There’s no extra charge for the crates. Just call me before you leave work, so I know when to expect you.',
    [
      [
        'Why is Chris calling?',
        [
          'The truck is at the wrong building.',
          'One package is too large for a doorway.',
          'The elevator has stopped working.',
          'A glass table has broken.',
        ],
        'B',
        '箱子过不了货梯的窄门。录音没有说货梯坏了。',
      ],
      [
        'Why does Chris prefer to avoid the stairs?',
        [
          'The stairs are locked.',
          'The manager needs the space.',
          'He wants to protect fragile items.',
          'He would have to pay an extra fee.',
        ],
        'C',
        'glass 和 not risk it 表明他担心易碎品受损。',
      ],
      [
        'What should Maya bring?',
        ['A key', 'Two crates', 'A payment receipt', 'A work schedule'],
        'A',
        '小箱子由楼管借出，Maya 要带的是开箱的钥匙。',
      ],
    ],
  ),
  example(
    'listening',
    2,
    'A Change of Plans',
    'Hey Jules, I saw your message about the movie. I’d still love to go. I just realized my sister needs my car to pick up her new desk. If you can meet me at the station at six, we can catch the express bus together. The movie starts at seven thirty, so we’ll have time for a quick bite near the theatre. Oh, and don’t buy tickets. I used my points to get us two seats yesterday. You can get the popcorn this time.',
    [
      [
        'What has changed about the outing?',
        ['The venue', 'The movie', 'The date', 'The way they will travel'],
        'D',
        '车借给了姐姐，改为坐快线巴士，电影计划保留。',
      ],
      [
        'Where should Jules meet the speaker?',
        ['At the station', 'Outside the theatre', 'At the furniture store', 'At a restaurant'],
        'A',
        '约定六点在车站碰面，电影院附近吃饭是后续安排。',
      ],
      [
        'What has the speaker already done?',
        ['Bought snacks', 'Picked up a desk', 'Reserved two seats', 'Paid for dinner'],
        'C',
        'used my points to get us two seats 表示已兑换座位。',
      ],
    ],
  ),
  example(
    'listening',
    3,
    'A Library Card for Tools',
    'Welcome to the neighbourhood tool library. A regular library card lets you browse the online catalogue, but borrowing tools requires a separate membership. You can sign up at the front desk with photo identification. Most tools can be kept for a week. Power washers are the exception. Please bring those back within two days, even if the library is closed. A member of our maintenance team will be at the side entrance each morning from eight until ten to accept returns. Do not put tools in the book return slot.',
    [
      [
        'What is needed to sign up at the desk?',
        ['A utility bill', 'A cash deposit', 'Photo identification', 'A list of tools'],
        'C',
        '办理借工具所需的单独会员资格要出示带照片的证件。',
      ],
      [
        'How long may a member keep a power washer?',
        ['One day', 'Two days', 'One week', 'Two weeks'],
        'B',
        '先提到一般期限一周，随后用 exception 引出高压清洗机的特殊期限。',
      ],
      [
        'Where can a tool be returned on a closed day?',
        ['The book slot', 'The online catalogue', 'The front desk', 'The side entrance'],
        'D',
        '维修团队早上八点到十点在侧门接受归还。',
      ],
    ],
  ),
  example(
    'listening',
    4,
    'The Saturday Market',
    'The weekly farmers’ market is moving indoors this Saturday. Strong winds are expected along the waterfront, where the market is normally held. The recreation centre will host the vendors in its gymnasium, starting at the usual time of nine in the morning. Parking at the centre is limited because of a swimming competition. Shoppers are encouraged to take the free shuttle from the ferry terminal. The outdoor cooking demonstration has been cancelled, but the children’s gardening activity will go ahead indoors.',
    [
      [
        'What prompted the move?',
        ['A wind forecast', 'A lack of customers', 'A ferry delay', 'A swimming competition'],
        'A',
        '市场迁入室内是因为预计海滨会刮大风。',
      ],
      [
        'What should visitors do about transportation?',
        [
          'Use the centre’s parking garage',
          'Take the boat to the market',
          'Board a shuttle at the ferry terminal',
          'Walk from the waterfront',
        ],
        'C',
        '泳赛占用停车位，建议在码头坐免费接驳车。',
      ],
      [
        'Which activity is still scheduled?',
        ['A cooking lesson', 'Gardening for children', 'An outdoor concert', 'A tour of the waterfront'],
        'B',
        'but 后明确说儿童园艺活动改在室内照常进行。',
      ],
    ],
  ),
  example(
    'listening',
    5,
    'Choosing a Volunteer Shift',
    'Let me recap what our group agreed on. Priya wanted to hold the park cleanup early in the morning to avoid the heat. Dean pointed out that the first bus doesn’t get here until nine fifteen, so some volunteers would miss the start. We settled on nine thirty and agreed to finish by eleven. Priya will collect gloves from the city office on Friday. Dean will borrow a wagon to carry the bags. We still need someone to bring drinking water. If you can help with that, please send a message tonight.',
    [
      [
        'Why did Priya suggest an early start?',
        [
          'To meet the first bus',
          'To collect gloves',
          'To finish before the office opens',
          'To work in cooler weather',
        ],
        'D',
        'Priya 的理由是避开高温。',
      ],
      [
        'When will the cleanup begin?',
        ['At nine fifteen', 'At nine thirty', 'At eleven', 'On Friday evening'],
        'B',
        '九点十五是首班车到站时间，最终商定九点半开始。',
      ],
      [
        'Which responsibility remains open?',
        ['Supplying water', 'Borrowing a wagon', 'Collecting gloves', 'Finding garbage bags'],
        'A',
        '结尾 still need someone 明确提出还缺送水的人。',
      ],
    ],
  ),
  example(
    'listening',
    6,
    'Quiet Hours at the Pool',
    'Some neighbours think the pool should reserve an entire afternoon for quiet swimming. As a parent, I understand why people need a break from the noise. My son finds the whistles and music overwhelming too. Still, taking an afternoon away from swimming lessons would leave many families without a class. Why not try turning off the music for the first hour of each day instead? We could survey swimmers after a month and decide whether a longer quiet period would be useful.',
    [
      [
        'How does the speaker feel about a quieter pool?',
        [
          'Only instructors could benefit.',
          'The existing policy is perfect.',
          'The idea has value, but the proposed length is a problem.',
          'All lessons should be moved to the evening.',
        ],
        'C',
        '说话人认可安静时段的价值，但担心整个下午影响课程。',
      ],
      [
        'What does the speaker propose as a first step?',
        [
          'Remove all whistles',
          'Cancel afternoon lessons',
          'Reserve one afternoon each week',
          'Switch off music for an hour each morning',
        ],
        'D',
        '注意 instead 之前提出的替代办法。',
      ],
      [
        'How would the speaker assess the change?',
        [
          'Ask swimmers for feedback',
          'Count the number of whistles',
          'Compare membership fees',
          'Test children’s swimming skills',
        ],
        'A',
        '一个月后调查游泳者的反馈。',
      ],
    ],
  ),
  example(
    'reading',
    1,
    'The Greenhouse Key',
    `Hi Leon,

Thank you for taking my Saturday shift at the community greenhouse. I’d planned to meet you at the gate at eight, but my appointment has been moved up. I’ve left the key in a sealed envelope at the bakery across the road. The owner, Mia, opens at seven thirty. Please return the key to the greenhouse office when your shift ends at noon.

The new seedlings by the window were watered on Friday evening. Only the hanging baskets need water in the morning. If the temperature reaches twenty-five degrees, open the roof vents. The switch by the door controls the fans, not the vents. The vent handle is above the sink.

One last thing. The school group is coming next Saturday, so there’s no need to put out the extra stools this weekend.

Thanks again,
Rosa`,
    [
      [
        'Why will Rosa miss the handover?',
        [
          'Her appointment is earlier than expected.',
          'The bakery is closed.',
          'The school group has arrived.',
          'She has lost the key.',
        ],
        'A',
        'moved up 表示预约提前。',
      ],
      [
        'What should Leon water on Saturday morning?',
        ['The seedlings', 'The plants by the sink', 'The hanging baskets', 'All the greenhouse plants'],
        'C',
        'Only 限定了早晨需要浇水的植物。',
      ],
      [
        'Which reply shows that Leon understood the instructions?',
        [
          'I’ll leave the key at the bakery at noon.',
          'I’ll return the key to the office after my shift.',
          'I’ll put out the stools before eight.',
          'I’ll use the switch to open the roof vents.',
        ],
        'B',
        '面包店是取钥匙的地点，下班后要交回温室办公室。',
      ],
    ],
  ),
  example(
    'reading',
    2,
    'A Weekend Workshop',
    `HARBOUR ARTS CENTRE  /  WEEKEND PROGRAM

Course | Day and time | Fee | What to bring
Printmaking | Sat 9–11 am | $24 | Apron
Clay bowls | Sat 1–4 pm | $35 | Nothing
Street photography | Sun 10 am–noon | $20 | Camera
Watercolour | Sun 1–3 pm | $28 | Nothing

Members receive a $5 discount on any one course per weekend. Materials are included unless listed above. Clay bowls must be picked up one week after the class. Participants must register online by Thursday.

Message from Nina
I work all day Saturday. On Sunday I need to be home before four, and I don’t have a camera. I’m a member and can spend up to $25 after the discount. Could you help me choose a course?`,
    [
      [
        'Which course fits all of Nina’s requirements?',
        ['Printmaking', 'Clay bowls', 'Street photography', 'Watercolour'],
        'D',
        '周日只有摄影和水彩，摄影需要相机。水彩折后 23 元，下午三点结束。',
      ],
      [
        'If two friends each take the clay course, what will they need to do later?',
        ['Return their aprons', 'Pick up their work', 'Buy extra clay', 'Email a photo'],
        'B',
        '陶碗需要在课程结束一周后领取。',
      ],
      [
        'A member taking printmaking and watercolour in one weekend will pay how much?',
        ['$42', '$47', '$52', '$57'],
        'B',
        '原价合计 52 元，每个周末仅一门课程可减 5 元。',
      ],
    ],
  ),
  example(
    'reading',
    3,
    'How a Street Stays Cool',
    `A. On summer afternoons, paved surfaces absorb energy from sunlight. They release heat slowly after sunset. That is why two streets just a few blocks apart can feel very different at night, depending on how much of the ground is covered by pavement.

B. A city team installed small temperature sensors along four streets. Volunteers placed them at the same height and checked them every two hours for six weeks. This made it easier to compare locations without confusing differences in placement with changes in air temperature.

C. The coolest walking route was lined with mature trees. Although newly planted trees contributed little shade during the trial, the researchers expect the difference to grow as the trees develop. They caution against judging a planting project by its first summer alone.

D. Local businesses offered to water young trees in exchange for advice from city gardeners. The arrangement reduced the demand on maintenance crews and gave shop owners a role in caring for the street outside their premises.`,
    [
      [
        'Which paragraph explains how the study kept its measurements consistent?',
        ['A', 'B', 'C', 'D'],
        'B',
        'B 段提到传感器高度一致，并按固定间隔检查。',
      ],
      [
        'Which paragraph describes a partnership that saved staff time?',
        ['A', 'B', 'C', 'D'],
        'D',
        'D 段写商户与园艺人员合作，减少维护工作量。',
      ],
      [
        'Which paragraph suggests that a benefit may take years to appear?',
        ['A', 'B', 'C', 'D'],
        'C',
        'C 段强调新树长大后遮阴效果才会逐渐显现。',
      ],
    ],
  ),
  example(
    'reading',
    4,
    'Should the Library Lend Tools?',
    `THE NEIGHBOURHOOD POST

Local librarian Sam Ortega wants to turn a small storage room into a tool library. Residents could borrow drills and sewing machines for short projects. Ortega says the service would help people who cannot afford equipment they only need once. A neighbourhood association has offered to donate a starter collection.

Councillor Julie Park welcomes the donation but questions the ongoing cost. Staff would need training, and the equipment would require regular inspections. Park proposes a six-month pilot with a separate budget so that book purchases would be unaffected.

READER COMMENT
As someone who repairs appliances for a living, I’m delighted to see the tools come out of our garages. Still, a drill sitting on a shelf is no use to someone who has never held one. I’d be willing to teach a free Saturday class if the library provided the space. — Nadia`,
    [
      [
        'What is Sam Ortega’s main reason for starting the service?',
        [
          'To increase book sales',
          'To reduce the cost of occasional projects',
          'To give staff technical training',
          'To sell donated equipment',
        ],
        'B',
        'Ortega 关注只偶尔使用设备的居民能否负担。',
      ],
      [
        'What is Julie Park most concerned about?',
        [
          'The size of the room',
          'The lack of donated tools',
          'The expense of running the service',
          'The number of library members',
        ],
        'C',
        'ongoing cost 指后续培训和检查等持续开支。',
      ],
      [
        'What would Nadia most likely want the library to add?',
        [
          'Practical instruction',
          'A charge for weekend loans',
          'A second storage room',
          'A longer borrowing period',
        ],
        'A',
        '她愿意提供免费课程来帮助初学者使用设备。',
      ],
    ],
  ),
];
const bankOrigin = { self: '自编练习', ai: 'AI 生成 · 非官方题' };
const bankLetters = 'ABCD';
function typeChoices(skill) {
  if (skill === 'speaking') return speechNames();
  if (skill === 'writing') return writingNames;
  return byLabels(exerciseTypes[skill]);
}
function libraryOf(skill) {
  const examples = quizSkills.includes(skill)
    ? samples.filter((x) => x.skill === skill)
    : Object.entries(typeChoices(skill)).map(([type, title]) => ({
        id: 'sample-' + skill + '-' + type,
        skill,
        type: skill === 'speaking' ? +type : type,
        title,
        material: prompts[type],
        source: 'ai',
        questions: [],
      }));
  return [...newest(all('exercises').filter((x) => x.skill === skill)), ...examples];
}
function validExercise(v) {
  const text = (t, n) => typeof t === 'string' && t.trim().length > 0 && t.length <= n;
  if (
    !v ||
    typeof v.source !== 'string' ||
    !skills.includes(v.skill) ||
    !Object.hasOwn(bankOrigin, v.source) ||
    !text(v.title, 120) ||
    !text(v.material, 12000) ||
    !Array.isArray(v.questions)
  )
    return false;
  if (v.skill === 'speaking')
    return Number.isInteger(v.type) && v.type >= 1 && v.type <= 8 && !v.questions.length;
  if (v.skill === 'writing') return ['email', 'survey'].includes(v.type) && !v.questions.length;
  return (
    text(v.type, 60) &&
    v.questions.length >= 1 &&
    v.questions.length <= 50 &&
    v.questions.every((q) => {
      return (
        q &&
        text(q.prompt, 500) &&
        Array.isArray(q.options) &&
        q.options.length === 4 &&
        q.options.every((o) => text(o, 300)) &&
        new Set(q.options.map((o) => o.trim().toLowerCase())).size === 4 &&
        /^[A-D]$/.test(q.answer) &&
        typeof q.explanation === 'string' &&
        q.explanation.length <= 1500
      );
    })
  );
}
function exerciseContent({ skill, title, type, material, questions, source }) {
  return { skill, title, type, material, questions, source };
}
function exerciseKey(v) {
  return JSON.stringify(exerciseContent(v));
}
function scoreExercise(set, answers) {
  if (
    !validExercise(set) ||
    !quizSkills.includes(set.skill) ||
    answers.length !== set.questions.length ||
    !answers.every((v) => /^[A-D]$/.test(v))
  )
    throw new Error('请完成每一道题后再提交。');
  const wrong = [];
  set.questions.forEach((q, i) => {
    if (answers[i] !== q.answer) wrong.push(i);
  });
  const total = answers.length,
    correct = total - wrong.length;
  return { wrong, correct, total, percent: Math.round((correct * 10000) / total) / 100 };
}
