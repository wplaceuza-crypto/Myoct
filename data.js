// Myoct! RPCG - Complete Game Data (All 10 Jobs, All 10 Initial Skills, All 64 Numbered Skills 001-064)

window.MYOCT_DATA = (function () {
  const JOBS = [
    {
      id: "knight",
      name: "騎士",
      weapon: "ロングソード",
      icon: "🛡️",
      hp: 38,
      atk: 7,
      def: 1,
      spd: 120,
      acc: 32,
      mana: 0,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "加虐心",
      passiveDesc: "自身の攻撃で11ダメージ以上を与えた場合、相手の全スキルの残りCTを1ロール伸ばす。",
      initialSkills: ["init_attack", "init_guard"]
    },
    {
      id: "gunman",
      name: "ガンマン",
      weapon: "リボルバー",
      icon: "🔫",
      hp: 38,
      atk: 3,
      def: 0,
      spd: 135,
      acc: 25,
      mana: 0,
      normalHits: 2,
      isRanged: true,
      ignoreDef: 0,
      passiveName: "出血",
      passiveDesc: "通常攻撃は2回ヒット(各基礎3+攻撃力補正)。通常攻撃でダメージを2回与える度に相手の回復を1回無効化する。",
      initialSkills: ["init_lockon", "init_attack"]
    },
    {
      id: "ninja",
      name: "ニンジャ",
      weapon: "忍刀",
      icon: "🥷",
      hp: 36,
      atk: 5,
      def: 0,
      spd: 130,
      acc: 32,
      mana: 3,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "相対的速度",
      passiveDesc: "与ダメージを「(自身の速度 - 相手の速度) ÷ 10（切り上げ）」分向上させる。",
      initialSkills: ["init_ambush", "init_stepin"]
    },
    {
      id: "sage",
      name: "賢者",
      weapon: "魔導書",
      icon: "📖",
      hp: 31,
      atk: 2,
      def: 0,
      spd: 112,
      acc: 33,
      mana: 6,
      normalHits: 1,
      isRanged: true,
      ignoreDef: 0,
      passiveName: "魔導書の加護",
      passiveDesc: "装備している間、マナに限り外部（相手）からのいかなる増減干渉も受け付けない。",
      initialSkills: ["init_wisdom", "init_guard"]
    },
    {
      id: "vampire",
      name: "ヴァンパイア",
      weapon: "吸血剣",
      icon: "🦇",
      hp: 30,
      atk: 5,
      def: 1,
      spd: 120,
      acc: 20,
      mana: 3,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "吸血",
      passiveDesc: "通常攻撃でダメージを与えた場合、与えたダメージ分体力を回復。超過分は最大体力を増加（上限45）。",
      initialSkills: ["init_attack", "init_wisdom"]
    },
    {
      id: "samurai",
      name: "サムライ",
      weapon: "日本刀",
      icon: "⚔️",
      hp: 35,
      atk: 9,
      def: 0,
      spd: 100,
      acc: 30,
      mana: 0,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "弾き",
      passiveDesc: "近接攻撃を受けた際1d100を振り、自身の確定率（上限30%）以下ならば特殊防御［弾き］で攻撃を無効化する。",
      initialSkills: ["init_crossslash", "init_ambush"]
    },
    {
      id: "warrior",
      name: "戦士",
      weapon: "斧",
      icon: "🪓",
      hp: 42,
      atk: 8,
      def: 2,
      spd: 80,
      acc: 40,
      mana: 0,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "鎧砕き",
      passiveDesc: "攻撃命中後、相手の防御力を2ロールの間 -6 する（重複しない）。",
      initialSkills: ["init_growth", "init_attack"]
    },
    {
      id: "assassin",
      name: "アサシン",
      weapon: "短刀と短剣",
      icon: "🗡️",
      hp: 35,
      atk: 4,
      def: 0,
      spd: 130,
      acc: 30,
      mana: 0,
      normalHits: 2,
      isRanged: false,
      ignoreDef: 1,
      passiveName: "暗殺術",
      passiveDesc: "通常攻撃は2連撃(各4+補正)でそれぞれ防御力を1無視。確定命中攻撃を[10+(自速度-相手速度)]%で回避。",
      initialSkills: ["init_stepin", "init_crossslash"]
    },
    {
      id: "archer",
      name: "アーチャー",
      weapon: "弓",
      icon: "🏹",
      hp: 36,
      atk: 5,
      def: 1,
      spd: 110,
      acc: 42,
      mana: 0,
      normalHits: 1,
      isRanged: true,
      ignoreDef: 0,
      passiveName: "引き絞り",
      passiveDesc: "1ロール「弦を引く」ことで、次のロールの攻撃ダメージを +4 する。",
      initialSkills: ["init_lockon", "init_growth"]
    },
    {
      id: "sword_saint",
      name: "剣聖",
      weapon: "聖剣",
      icon: "✨",
      hp: 38,
      atk: 7,
      def: 1,
      spd: 130,
      acc: 20,
      mana: 0,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "神速の剣士",
      passiveDesc: "［即効］を持つスキルを発動する度に、自身の攻撃力が永続で +1 上昇する。",
      initialSkills: ["init_godspeed", "init_crossslash"]
    },
    {
      id: "summoner",
      name: "サモナー",
      weapon: "鞭",
      icon: "🦁",
      hp: 35,
      atk: 6,
      def: 1,
      spd: 100,
      acc: 30,
      mana: 3,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "ペット召喚",
      passiveDesc: "毎ターン終了時、ペットが［攻撃力50%］の威力の攻撃をしてくれる！（かわいい猫ちゃん？いいや、ライオンだよ！ガオー！）",
      initialSkills: ["init_bite", "init_guard"]
    },
    {
      id: "fighter",
      name: "格闘家",
      weapon: "身体",
      icon: "🥊",
      hp: 38,
      atk: 6,
      def: 0,
      spd: 120,
      acc: 25,
      mana: 0,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "渾身の一撃",
      passiveDesc: "相手にダメージを与える際、自身の確定率と同じ確率（最大40%）でダメージが1.5倍（切り上げ）になる。",
      initialSkills: ["init_crush", "init_kick"]
    },
    {
      id: "priest",
      name: "神官",
      weapon: "祈り",
      icon: "🙏",
      hp: 32,
      atk: 2,
      def: 0,
      spd: 100,
      acc: 30,
      mana: 0,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "祈り",
      passiveDesc: "受ける回復と毎ターンのマナを+1する。初期スキルが強力！",
      initialSkills: ["init_sacred_prayer", "init_sacred_mace"]
    },
    {
      id: "beastman",
      name: "獣人",
      weapon: "爪",
      icon: "🐺",
      hp: 47,
      atk: 10,
      def: 1,
      spd: 130,
      acc: 40,
      mana: 0,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "野性",
      passiveDesc: "戦闘開始時、ランダムなスキル2つに［除去］を付与し除外する。ロル終了時にマナを得られない。",
      initialSkills: ["init_scratch", "init_moonlight"]
    },
    {
      id: "imprisoner",
      name: "幽閉術師",
      weapon: "大剣くらいでかい筆",
      icon: "🖌️",
      hp: 40,
      atk: 3,
      def: 0,
      spd: 115,
      acc: 32,
      mana: 5,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "幽閉",
      passiveDesc: "自分が付与する全てのデバフや妨害の効果時間+1ターン。",
      initialSkills: ["init_wind_to_flower", "init_clouds_to_moon"]
    },
    {
      id: "phoenix",
      name: "不死鳥",
      weapon: "爪",
      icon: "🔥",
      hp: 16,
      atk: 6,
      def: 0,
      spd: 100,
      acc: 25,
      mana: 0,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "リザレクション",
      passiveDesc: "戦闘開始時に「リザレクション」を2付与。3ロルに1回「リザレクション」を+1。死亡時に1消費して最大体力を半分失い、体力全回復で復活する。",
      initialSkills: ["init_revival_dance", "init_fuji"]
    },
    {
      id: "jester",
      name: "道化師",
      weapon: "道化の心器",
      icon: "🤡",
      hp: 38,
      atk: 6,
      def: 0,
      spd: 120,
      acc: 35,
      mana: 0,
      normalHits: 4,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "道化の心＆心器可変",
      passiveDesc: "初期スキル発動ごとに速度+2。武器は短剣(2ダメ×4回)／大玉(速度+10・確定-5%・1T後現在HP×0.3ダメ)／大鎌(速度+15・攻撃+2)に任意可変（変化ターンは通常攻撃不可・自傷3固定ダメ）。毎ターン終了時1d5で1ならランダム変化。",
      initialSkills: ["init_marionette", "init_juggle"]
    },
    {
      id: "manhunter",
      name: "人狩り",
      weapon: "大剣と短剣",
      icon: "🩸",
      hp: 35,
      atk: 6,
      def: 1,
      spd: 120,
      acc: 35,
      mana: 0,
      normalHits: 2,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "人狩り",
      passiveDesc: "通常攻撃は1段目6・2段目4の2連撃。ダメージを与えるたび相手に［出血］を20付与し、100到達で現在体力の30%（切り上げ）を失わせる。",
      initialSkills: ["init_fatal_stance", "init_fatal_sword"]
    },
    {
      id: "verify_dummy",
      name: "検証用ダミー",
      weapon: "サンドバッグ",
      icon: "🧪",
      verifyOnly: true,
      hp: 1073741824,
      atk: 0,
      def: 0,
      spd: 100,
      acc: 100,
      mana: 0,
      normalHits: 1,
      isRanged: false,
      ignoreDef: 0,
      passiveName: "必中被弾（検証専用）",
      passiveDesc: "検証モード専用役職。この職業には例外的に全ての攻撃が必中する。",
      initialSkills: ["init_guard", "init_wisdom"]
    }
  ];

  // Initial / Basic Skills (10)
  const INITIAL_SKILLS = [
    {
      id: "init_attack",
      no: "初期",
      name: "アタック",
      category: "buff",
      categoryLabel: "強化スキル",
      cost: 0,
      cd: 3,
      tags: ["即効"],
      desc: "このロールの間、自身の攻撃力+3・確定率+10%。［即効］"
    },
    {
      id: "init_lockon",
      no: "初期",
      name: "ロックオン",
      category: "buff",
      categoryLabel: "強化スキル",
      cost: 0,
      cd: 3,
      tags: [],
      desc: "次の一回の攻撃の確定率を+50%上昇させる。"
    },
    {
      id: "init_harden",
      no: "初期",
      name: "硬化",
      category: "buff",
      categoryLabel: "強化スキル",
      cost: 0,
      cd: 0,
      tags: ["除去"],
      desc: "自身の防御力が永続で+1増える。［除去］"
    },
    {
      id: "init_wisdom",
      no: "初期",
      name: "知恵の書",
      category: "buff",
      categoryLabel: "強化スキル",
      cost: 0,
      cd: 1,
      tags: [],
      desc: "マナを3得る。"
    },
    {
      id: "init_guard",
      no: "初期",
      name: "ガード",
      category: "defense",
      categoryLabel: "防御スキル",
      cost: 0,
      cd: 3,
      tags: [],
      desc: "シールドを4得る。"
    },
    {
      id: "init_crossslash",
      no: "初期",
      name: "十文字切り",
      category: "attack",
      categoryLabel: "攻撃スキル",
      cost: 0,
      cd: 1,
      tags: [],
      isMelee: true,
      desc: "相手に4ダメージを2回与える。"
    },
    {
      id: "init_stepin",
      no: "初期",
      name: "踏み込み",
      category: "buff",
      categoryLabel: "強化スキル",
      cost: 0,
      cd: 0,
      tags: ["除去"],
      desc: "自身の速度が永続で+10上がる。［除去］"
    },
    {
      id: "init_growth",
      no: "初期",
      name: "成長",
      category: "buff",
      categoryLabel: "強化スキル",
      cost: 0,
      cd: 3,
      tags: [],
      desc: "自身の攻撃力が永続で+1上がる。"
    },
    {
      id: "init_godspeed",
      no: "初期",
      name: "神速切り",
      category: "attack",
      categoryLabel: "攻撃スキル",
      cost: 0,
      cd: 2,
      tags: ["即効"],
      isMelee: true,
      maxUses: 3,
      desc: "相手に4ダメージを与える。［即効］（3回使用すると［除外］される）"
    },
    {
      id: "init_ambush",
      no: "初期",
      name: "奇襲",
      category: "attack",
      categoryLabel: "攻撃スキル",
      cost: 0,
      cd: 2,
      tags: [],
      isMelee: true,
      desc: "相手が前ロール時に攻撃していなかった時のみ発動可能。攻撃力+3のダメージを与える。"
    },
    {
      id: "init_bite",
      no: "初期",
      name: "いけー！噛みつき！",
      category: "attack",
      categoryLabel: "攻撃スキル",
      cost: 0,
      cd: 3,
      tags: ["即効"],
      isMelee: true,
      desc: "ペットが即座に1回攻撃（攻撃力50%のダメージ）する！［即効］"
    },
    {
      id: "init_crush",
      no: "初期",
      name: "破砕撃",
      category: "attack",
      categoryLabel: "攻撃スキル",
      cost: 0,
      cd: 2,
      tags: [],
      isMelee: true,
      desc: "相手に攻撃力+2のダメージを与える。このスキルで相手が10ダメージ以上受けた時、相手の防御力を永続で-1する。"
    },
    {
      id: "init_kick",
      no: "初期",
      name: "強蹴",
      category: "attack",
      categoryLabel: "攻撃スキル",
      cost: 0,
      cd: 3,
      tags: [],
      isMelee: true,
      desc: "相手に攻撃力+3のダメージを与える。このスキルで相手が10ダメージ以上受けた時、相手の確定率を1ターンの間-10%する。"
    },
    {
      id: "init_sacred_prayer",
      no: "初期",
      name: "神聖な祈り",
      category: "buff",
      categoryLabel: "回復",
      cost: 2,
      cd: 1,
      tags: [],
      desc: "自分の体力を4回復し、シールドを2得る。"
    },
    {
      id: "init_sacred_mace",
      no: "初期",
      name: "神聖なメイス",
      category: "attack",
      categoryLabel: "神聖",
      cost: 2,
      cd: 3,
      tags: [],
      isMelee: true,
      desc: "現在体力40%分の確定率ボーナスを得て5ダメージを与える。前のターンに神聖な祈りを使ったなら現在体力40%分の追加ダメージ。"
    },
    {
      id: "init_scratch",
      no: "初期",
      name: "ひっかき",
      category: "attack",
      categoryLabel: "多段ATK",
      cost: 0,
      cd: 2,
      tags: [],
      isMelee: true,
      desc: "通常攻撃を2回行う。ただし攻撃力は×0.8（切り上げ）として扱う。"
    },
    {
      id: "init_moonlight",
      no: "初期",
      name: "月光",
      category: "buff",
      categoryLabel: "自己強化",
      cost: 0,
      cd: 5,
      tags: [],
      desc: "次のロル、あなたの攻撃力を×1.3（切り上げ）する。"
    },
    {
      id: "init_wind_to_flower",
      no: "初期",
      name: "華には風と",
      category: "obstruction",
      categoryLabel: "妨害",
      cost: 3,
      cd: 3,
      tags: [],
      isMelee: true,
      desc: "前のターンで「月には叢雲」を使用したなら［即効］を得る。筆で相手を一閃し、1ターン速度-30%を与える。"
    },
    {
      id: "init_clouds_to_moon",
      no: "初期",
      name: "月には叢雲",
      category: "obstruction",
      categoryLabel: "妨害",
      cost: 2,
      cd: 2,
      tags: [],
      isMelee: true,
      desc: "筆で相手を一薙ぎし、2ターン相手の最終与ダメージ-30%。"
    },
    {
      id: "init_revival_dance",
      no: "初期",
      name: "復活の舞",
      category: "buff",
      categoryLabel: "自己強化",
      cost: 3,
      cd: 5,
      tags: ["即効"],
      desc: "「リザレクション」で復活したロルまたはその次のロルでのみ発動可能。このロルの間、攻撃力×1.8・防御力+3・速度+50。［即効］"
    },
    {
      id: "init_fuji",
      no: "初期",
      name: "富士",
      category: "buff",
      categoryLabel: "自己強化",
      cost: 0,
      cd: 2,
      tags: [],
      desc: "2回、現在の「リザレクション」分の最大体力を失い「リザレクション」を1得る。次の相手のロルの間に死亡した場合、追加で「リザレクション」を2得る。"
    },
    {
      id: "init_marionette",
      no: "初期",
      name: "操り人形",
      category: "obstruction",
      categoryLabel: "妨害スキル",
      cost: 3,
      cd: 4,
      tags: [],
      desc: "1d2を振り、1なら自身を、2なら相手を2ターンの間速度×0.6にする。"
    },
    {
      id: "init_juggle",
      no: "初期",
      name: "お手玉",
      category: "buff",
      categoryLabel: "強化・妨害・回復",
      cost: 0,
      cd: 0,
      tags: ["即効"],
      desc: "発動後、任意で球を回し続ける（1回につき1ターン消費・解放時に継続回数分のマナ消費＆CT）。解放時1d3：①自身の攻撃＆速度+(1+2×回数)、②相手の速度-(10+2×回数)、③自身の最大体力＆現在HP+(2+2×回数)。［即効］（1ターン1回まで）"
    },
    {
      id: "init_fatal_stance",
      no: "初期",
      name: "致命の構え",
      category: "buff",
      categoryLabel: "強化スキル",
      cost: 0,
      cd: 3,
      tags: [],
      desc: "［構え］となり、ダメージを受けた時［構え］を失い攻撃者に通常攻撃を1回行う。［構え］中、速度+30・防御+1。"
    },
    {
      id: "init_fatal_sword",
      no: "初期",
      name: "致命の剣",
      category: "attack",
      categoryLabel: "攻撃スキル",
      cost: 0,
      cd: 3,
      tags: [],
      isMelee: true,
      desc: "4のダメージを3回与えて、それぞれ［出血］を15蓄積させる。［構え］があるなら、それを失い［即効］を得る。"
    }
  ];

  // All 64 Numbered Skills (001 - 064)
  const NUMBERED_SKILLS = [
    {
      id: "001", no: "001", name: "補充", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "自身の［除外］が付与されている全スキルから［除外］を消す（その後このスキルに除外が付与される）。［除去］"
    },
    {
      id: "002", no: "002", name: "マナ増幅", category: "buff", categoryLabel: "強化スキル",
      cost: 2, cd: 0, tags: [],
      desc: "2マナを消費して発動し、マナを6得る。"
    },
    {
      id: "003", no: "003", name: "腐食液", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "相手が戦闘前に手に入れた所持スキルからランダム1つに［除外］を付与する。［除去］"
    },
    {
      id: "004", no: "004", name: "トラップ", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "相手のランダムな所持スキル1つに罠を仕掛ける。相手がそのスキルを発動した際、7ダメージを与える。［除去］"
    },
    {
      id: "005", no: "005", name: "掠め取り", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 3, tags: [],
      desc: "相手が所持しているスキルの中からランダムに1つをコピーして即座に発動する。"
    },
    {
      id: "006", no: "006", name: "確率的オウム", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 3, cd: 3, tags: [],
      flavor: "全てを吐き出すかの鳥は\nやがて全てを作り出すだろう",
      desc: "1d100を振り、0-25:相手攻撃力-2 / 26-50:防御力-2 / 51-75:速度-2 / 76-100:確定率-2（2ロール後に消失）。"
    },
    {
      id: "007", no: "007", name: "リロード", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 3, tags: [],
      desc: "自身の［除外］がついたスキルから1つを選び、［除外］を解除する。（一度選択したスキルは選べない）"
    },
    {
      id: "008", no: "008", name: "ワンライフ", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 5, cd: 0, tags: ["除去"],
      flavor: "その身に宿す根源は一つのみ\n失えば二度と帰らず、\n根源は永久に失われるだろう",
      desc: "1d2を振り、1なら自身、2なら相手に4ロールの間「回復無効」を付与する。［除去］"
    },
    {
      id: "009", no: "009", name: "燃える拳", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 2, tags: [],
      desc: "相手は次の自分の攻撃で受けたダメージに等しい量の最大体力を失う。"
    },
    {
      id: "010", no: "010", name: "この身に 尋常の闇を", category: "attack", categoryLabel: "多段ATK・終幕",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "［龍臨］状態になる。攻撃・スキル発動時に攻撃力+1の魔法追撃(確定率+40%)。毎自ロル前マナ3消費、払えないと解除＆不足×5の最大体力ダメージ。［除去］"
    },
    {
      id: "011", no: "011", name: "死刑宣告", category: "attack", categoryLabel: "攻撃スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "3ロール後、戦闘中最もダメージを与えた回数が多い側が、相手に「与ダメージ回数×4」を確定率100%で与える。［除去］"
    },
    {
      id: "012", no: "012", name: "魔力の盾", category: "defense", categoryLabel: "防御スキル",
      cost: 2, cd: 3, tags: [],
      desc: "自身の現在体力の半分（切り上げ）に等しいシールドを得る。"
    },
    {
      id: "013", no: "013", name: "シュレディンガーの猫", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 3, cd: 0, tags: ["除去"],
      flavor: "死と生、相反する二柱を持ち合わせた猫は\nやがて混ざり合い影響を及ぼす",
      desc: "1d2を振り、1が出たら自身の体力を1/2(切り上げ)、2が出たら相手の体力を1/2(切り上げ)にする。［除去］"
    },
    {
      id: "014", no: "014", name: "デッドリー・デッド・デッドエンド", category: "attack", categoryLabel: "武装",
      cost: 0, cd: 0, tags: ["除去"],
      flavor: "死神は鎌を放り投げた。その者を生かしたいと願ったから。その者は鎌を拾い、戦いに勝ち、そして代償を払った。",
      desc: "体力5消費し武器が［大鎌］化(攻撃×1.2+1、速度+25、確定+25%、毎ロル体力-2)。任意破棄可(破棄後1ロル攻撃力0)。［除去］"
    },
    {
      id: "015", no: "015", name: "星を呑む翼", category: "defense", categoryLabel: "防御・反撃",
      cost: 2, cd: 3, tags: [],
      desc: "次ターン開始時まで、相手から受ける攻撃を吸収しダメージを無効化する。次ターン、吸収した値の半分の攻撃力と半分の体力回復を得る。(使用後次ロル終了まで他の回復・強化不可)"
    },
    {
      id: "016", no: "016", name: "全能の瞳", category: "buff", categoryLabel: "強化スキル",
      cost: 2, cd: 0, tags: ["除去"],
      desc: "2マナを消費し、自身の体力(最大含む)・攻撃力・防御力をそれぞれ+1する。［除去］"
    },
    {
      id: "017", no: "017", name: "フランケンシュタイン", category: "buff", categoryLabel: "強化スキル",
      cost: 3, cd: 0, tags: ["除去"],
      flavor: "黄泉より回帰した魂は\n死を宿す肉体へと回帰する",
      desc: "2ロール以内に倒されると体力30・攻撃×1.3で復活し2ロール行動。期間内に相手を倒せないと死亡直前体力分の貫通ダメージ。［除去］"
    },
    {
      id: "018", no: "018", name: "裁判", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 4, cd: 0, tags: ["除去"],
      flavor: "規則に従い罪を裁く者どもは\nやがて公平性を失い群衆の奴隷となるだろう\n傾きを持った天秤はやがて深淵へと堕ちる",
      desc: "4ロール後に裁判を開廷。その間最も攻撃回数の多い者の全ステータスを×0.75する。［除去］"
    },
    {
      id: "019", no: "019", name: "プロパガンダ", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 3, cd: 0, tags: ["除去"],
      flavor: "思考を忘却の彼方へ置き去った者たちは\nやがて外なる声によりその思考を取り戻す",
      desc: "3ロールの間、相手の速度を×0.75にする。［除去］"
    },
    {
      id: "020", no: "020", name: "扇動", category: "buff", categoryLabel: "強化スキル",
      cost: 3, cd: 0, tags: ["即効", "除去"],
      flavor: "指導者の名の元に矮小なる存在は群を成す\n群は圧倒的個を打破し\nやがて個へと回帰する",
      desc: "2ロールの間、自身の速度と攻撃力を×1.3にする。［即効］［除去］"
    },
    {
      id: "021", no: "021", name: "魔刻変換", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "以降、マナを消費するスキルは即発動せず、消費マナに等しいロール後にマナ0で自動発動する。［除去］"
    },
    {
      id: "022", no: "022", name: "天上天下開闢斬", category: "attack", categoryLabel: "刺突・貫通",
      cost: 0, cd: 4, tags: [], isMelee: true,
      flavor: "彼の最後の一撃は世の理を全て逸脱し、世界をも引き裂いた。",
      desc: "確定率+30%。攻撃力×100%の物理ダメージ。防御力・シールド・ダメージ無効/軽減を全て貫通する。"
    },
    {
      id: "023", no: "023", name: "ゴールドラッシュ", category: "buff", categoryLabel: "強化スキル",
      cost: 4, cd: 4, tags: [],
      flavor: "富は人の目を腐敗させ、人を盲目にする\nその眩い光は何物も逃れられぬ欲望を引き出し\n人々は虫のように集まる",
      desc: "1d3を振り、3が出た場合3ロールの間、自身の防御力×1.3、攻撃力×1.3、速度×0.75にする（切り上げ）。"
    },
    {
      id: "024", no: "024", name: "シールドスパイク", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 2, tags: [],
      desc: "あなたの次の一回の攻撃は、今持っているシールドの数に等しい分だけ威力が上乗せされる。"
    },
    {
      id: "025", no: "025", name: "生への執着", category: "buff", categoryLabel: "回復スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "自身のスキル反動・自傷で倒された場合、2回まで体力5で復活する。［除去］"
    },
    {
      id: "026", no: "026", name: "コズミックインカージョン", category: "attack", categoryLabel: "チャージ・範囲ATK",
      cost: 0, cd: 4, tags: [],
      flavor: "幾億の星の光が、重くお前にのしかかる。この力を扱えるものなら、やってみろ。",
      desc: "即座にマナ+3＆3ロール間速度-20%し毎ロルマナ+1。マナ未使用で3獲得すると次の通常攻撃が「攻撃+マナ×1.3」魔法攻撃(確定:速度×マナ、上限無し)に強化。"
    },
    {
      id: "027", no: "027", name: "万有引力の法則", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 4, cd: 0, tags: ["除去"],
      flavor: "あまねく全ては全てを引き寄せ\nやがて一は全を内包する\n見えざる力は今日も私たちを縛り付ける",
      desc: "3ロールの間、両者の速度をそれぞれ「最大体力÷5（切り上げ）」分下げる。［除去］"
    },
    {
      id: "028", no: "028", name: "回復の劇薬", category: "buff", categoryLabel: "回復スキル",
      cost: 3, cd: 0, tags: [],
      flavor: "毒と薬は表裏一体、麻酔も使いすぎれば死が訪れ\n毒も量によっては症状を直す\n薬は一体どこから毒なのだろう",
      desc: "1d2を振り、1なら最大体力×0.75回復、2なら最大体力×0.75の自傷ダメージ。"
    },
    {
      id: "029", no: "029", name: "滅多切り", category: "attack", categoryLabel: "攻撃スキル",
      cost: 0, cd: 0, tags: ["除去"], isMelee: true,
      desc: "これまで通常攻撃または初期スキルで相手にダメージを与えた回数だけ、相手に4ダメージを与える。［除去］"
    },
    {
      id: "030", no: "030", name: "予習", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 1, tags: [],
      desc: "次に自分がマナを得る際、得るマナの数が+4増える。"
    },
    {
      id: "031", no: "031", name: "謀略の書", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 5, tags: [],
      desc: "相手のマナを最大4失わせ、失わせた分のマナを自分が得る。"
    },
    {
      id: "032", no: "032", name: "呪われし書", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 3, tags: [],
      desc: "次に相手がマナを得た時、相手は得たマナの3倍のダメージを受ける。"
    },
    {
      id: "033", no: "033", name: "マナの宝珠", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "これ以降、自分がマナを得る際、得るマナの数が毎回+1増える。［除去］"
    },
    {
      id: "034", no: "034", name: "瞑想", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "2ロールの間自身の速度が1になる。2ロール経過後、全ての［除去］スキルからランダムに2つ発動する。［除去］"
    },
    {
      id: "035", no: "035", name: "探索", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["即効", "除去"],
      desc: "マナを2得て、相手の所持スキルを全て公開する。［即効］［除去］"
    },
    {
      id: "036", no: "036", name: "呪われし刃", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 4, tags: [], isMelee: true,
      desc: "確定率+30%。相手に4ダメージを与える。命中した場合、相手が次に発動するスキルの効果を無効化する。"
    },
    {
      id: "037", no: "037", name: "ハイゼンベルクのサイコロ", category: "special", categoryLabel: "特殊スキル",
      cost: 2, cd: 2, tags: [],
      flavor: "何事も観測しない限り物事は決定せず\nリンゴは青くなり、銅像があると思っていたところは砂漠\n世界は神のサイコロの上で踊らされている",
      desc: "1d100を振り、出た番号のスキルの効果を発動する（存在しない番号なら不発）。"
    },
    {
      id: "038", no: "038", name: "煌天を穿つ烈火", category: "buff", categoryLabel: "妨害・自己強化",
      cost: 5, cd: 4, tags: [],
      flavor: "その日、天をも打ち倒す英雄が産まれた。",
      desc: "6ターン経過後に発動可。体力6回復＆次ロル終了まで速度+30%・与ダメ+20%。相手に1ロル速度-30%・与ダメ-20%＆マナ-3。"
    },
    {
      id: "039", no: "039", name: "浄化の手", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 2, tags: [], isMelee: true,
      desc: "相手に3ダメージを与える。命中した場合、相手の防御力が永続で-1下がる。"
    },
    {
      id: "040", no: "040", name: "失明", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "相手に1ダメージ。2ロールの間、相手は通常攻撃不可になり確定率が40%下がる。［除去］"
    },
    {
      id: "041", no: "041", name: "悪魔の霧", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 3, tags: [],
      desc: "相手に2ダメージを2回与える。使用後、このスロットは全スキルからランダムな別スキルに変化し続ける。"
    },
    {
      id: "042", no: "042", name: "倍返し", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 5, tags: [],
      desc: "相手が最後に発動したスキルを2回連続で発動する。"
    },
    {
      id: "043", no: "043", name: "守護者の盾", category: "defense", categoryLabel: "防御スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "シールドを1得る。その後シールドを全て消費し、消費した分だけ防御力が永続で増加する。［除去］"
    },
    {
      id: "044", no: "044", name: "覚醒", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "体力が最大体力の半分以下の時のみ発動可。体力10回復、攻撃力+2、防御力+2、マナ+2。［除去］"
    },
    {
      id: "045", no: "045", name: "時計仕掛けの神", category: "buff", categoryLabel: "強化魔法",
      cost: "turns", costLabel: "自ロール数", cd: 3, tags: [],
      desc: "自身の経過ロール数に等しいマナを消費。消費したマナ分体力を回復し、このスキル以外の全CTをリセット。"
    },
    {
      id: "046", no: "046", name: "加速", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["即効", "除去"],
      desc: "以降、自分が［即効］を持つスキルを発動するたびに速度が永続で+3上がる。［即効］［除去］"
    },
    {
      id: "047", no: "047", name: "オーバーヒート", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "自身に1ダメージを4回受ける。その後、自分が持っているスキルの数字（ダメージ・回復・回数・持続ターン・CT・コスト等）にすべて1を足す。［除去］"
    },
    {
      id: "048", no: "048", name: "ムラマサ", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "以降、自分が［除去］スキルを発動するたびに3ダメージを受け、攻撃力が永続で+1増える。［除去］"
    },
    {
      id: "049", no: "049", name: "朽ちた戦斧", category: "attack", categoryLabel: "攻撃スキル",
      cost: 0, cd: 0, tags: ["除去"], isMelee: true,
      desc: "この攻撃は確定率+40%され、相手に7+自身の攻撃力分のダメージを与える。［除去］"
    },
    {
      id: "050", no: "050", name: "爆弾", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 0, tags: ["自動発動"],
      desc: "相手からダメージを受けると相手の手札へ移動する。5ロール経過後に爆発し持ち主に10ダメージを与えて［除外］。"
    },
    {
      id: "051", no: "051", name: "処刑の大斧", category: "attack", categoryLabel: "攻撃スキル",
      cost: 0, cd: 3, tags: [], isMelee: true,
      desc: "確定率+30%。相手に「自身がこれまでスキルで受けた累計ダメージ+3」のダメージ。相手が倒れなければその半分(切り上げ)の反動ダメージ。"
    },
    {
      id: "052", no: "052", name: "マナブラスト", category: "attack", categoryLabel: "攻撃スキル",
      cost: 0, cd: 2, tags: [],
      desc: "マナを1得る。その後、相手に自身の現在マナ数に等しいダメージを与える。"
    },
    {
      id: "053", no: "053", name: "追憶の杖", category: "attack", categoryLabel: "攻撃スキル",
      cost: 10, cd: 0, tags: [],
      desc: "10マナ消費して発動。この戦闘中に自分が消費した累計マナ数×2のダメージを相手に与える。"
    },
    {
      id: "054", no: "054", name: "粘り気", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "相手のランダムな所持スキル1つに粘り気を付与。相手がそのスキルを発動した際、相手の速度が永続で-15下がる。［除去］"
    },
    {
      id: "055", no: "055", name: "ブラッドハーレーの黄金列車", category: "attack", categoryLabel: "高威力ATK",
      cost: 6, cd: 4, tags: [], isMelee: false,
      desc: "攻撃力の300%の物理ダメージ。速度の影響を受けない固有確定率(初期0%、自身の毎ロール+10%)で命中判定を行う。"
    },
    {
      id: "056", no: "056", name: "ヘイヴンの貪食/ヘリオンの拒食", category: "defense", categoryLabel: "変幻・防衛",
      cost: 0, cd: 1, tags: ["即効"],
      desc: "貪食(マナ+2・体力+3)⇄拒食(次ターン開始時まで防御+2・被ダメ-30%)が交互に変化。一巡ごとにCT+1。［即効］"
    },
    {
      id: "057", no: "057", name: "シュレーディンガーの魔法少女", category: "buff", categoryLabel: "終幕・マナ獲得",
      cost: 0, cd: 0, tags: ["即効", "除去"],
      desc: "10ターン経過後に発動可。マナ+20。既にマナ11以上なら相手マナ全消却＆相手のバフ・特殊状態を全解除＆相手全スキルにCT2付与。［即効］［除去］"
    },
    {
      id: "058", no: "058", name: "聖潔", category: "defense", categoryLabel: "デバフ解除",
      cost: 0, cd: 3, tags: ["即効"],
      desc: "マナ+1＆自身のデバフ全解除＆次ターン開始時まで相手からのマイナス効果無効。使用するたび自身の被ダメージが永続で+1。［即効］"
    },
    {
      id: "059", no: "059", name: "エントロピー増大の法則", category: "special", categoryLabel: "自動・法則",
      cost: 0, cd: 0, tags: ["自動発動"],
      flavor: "無秩序へ移行するこの世界はやがて均一化され\n全てが無意味と化し、燃え上がる陽光も\n全てを飲み込む漆黒もそれには抗えなかった",
      desc: "所持していると自動発動。毎ロール開始時に両者の全ステータスがランダムに「×(1d10÷10)」される（ロール終了で復元）。"
    },
    {
      id: "060", no: "060", name: "地獄門・ゴートゥヘル", category: "attack", categoryLabel: "開門・持続ATK",
      cost: 3, cd: 0, tags: ["除去"],
      desc: "開門後、毎自ロール時にマナ2を消費し相手に確定率100%で2固定ダメージ。マナ0で終了。［除去］"
    },
    {
      id: "061", no: "061", name: "飾り物の自由意志", category: "defense", categoryLabel: "防御スキル",
      cost: 3, cd: 5, tags: [],
      flavor: "自覚している自由意思は物理法則に従ったものにすぎず\n誰も自らの意思など持ち合わせていない\n飾り物の自由意思は今日も意志とは何かと物理法則に従ってゆく",
      desc: "発動後3ロールの間、確定率に関するデバフを一切受け付けない。"
    },
    {
      id: "062", no: "062", name: "コールオブサイレンス", category: "obstruction", categoryLabel: "静寂",
      cost: 4, cd: 3, tags: [],
      desc: "次ターン開始時まで全員スキルを発動できなくなる。20マナ以上あるなら［即効］を得て「ロードオブサイレンス」に変化し、3ターン［静寂の諸王］（毎ターン全員のスキル発動禁止＆確定率+15%・速度+10・攻撃力+1）を得る。"
    },
    {
      id: "063", no: "063", name: "非ユークリッド幾何学", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 5, cd: 4, tags: [],
      flavor: "湾曲した空間は絶対的指標を奪い\n私たちは”普通”に取り残されることだろう",
      desc: "2ロールの間、自身の攻撃スキルが外れた際に1d100を振り「最終確定率×1.2(切り上げ)」未満なら確実に命中させる。"
    },
    {
      id: "064", no: "064", name: "金のコイン", category: "special", categoryLabel: "特殊スキル",
      cost: 0, cd: 0, tags: ["自動発動"],
      desc: "戦闘前に引いた時点で自動発動。ランダムなスキルを追加で2つ獲得し、自身はデッキから削除される。"
    },
    {
      id: "065", no: "065", name: "放火", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 0, tags: ["除去"],
      flavor: "たちまち燃え上がるその焔は\n人々の回帰する場所を奪う\n今日もどこかで焔は燃え上がる",
      desc: "相手の所持スキルからランダム1つに付与：発動すると相手は最大体力を5失い解除。3ターン以内に発動しなければ［除外］される。［除去］"
    },
    {
      id: "066", no: "066", name: "暗号", category: "obstruction", categoryLabel: "特殊スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "自分と相手が1〜9の数を1つずつ選ぶ。一致すれば自分が25ダメージを受け、一致しなければ相手に8ダメージを与える。［除去］"
    },
    {
      id: "067", no: "067", name: "氷炎の結晶", category: "attack", categoryLabel: "攻撃スキル",
      cost: 2, cd: 2, tags: [],
      desc: "2マナ消費。相手に4ダメージ。ダメージを与えた場合、さらに相手の最大体力-4＆相手スキルランダム1つに1ターンCTを付与。"
    },
    {
      id: "068", no: "068", name: "聖霊の灯火", category: "attack", categoryLabel: "攻撃スキル",
      cost: 0, cd: 3, tags: ["即効"],
      desc: "相手に攻撃力の半分のダメージ。与えたダメージ分相手の最大体力を減らし、その分自身の最大体力を得る。［即効］"
    },
    {
      id: "069", no: "069", name: "竜の再生", category: "buff", categoryLabel: "回復スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "戦闘開始時の最大体力の半分（切り上げ）に等しい最大体力を得て、同じ値だけ体力を回復する。［除去］"
    },
    {
      id: "070", no: "070", name: "炎の祭壇", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "自身の最大体力を1d10失い、失った最大体力の2倍分だけ自身の確定率を永続で上昇させる。［除去］"
    },
    {
      id: "071", no: "071", name: "再誕", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "次の1回、自身が倒された時に最大体力の半分（切り上げ）の体力を得て復活する。［除去］"
    },
    {
      id: "072", no: "072", name: "リバースフォース", category: "obstruction", categoryLabel: "特殊スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "自身と相手の攻撃力と通常攻撃を入れ替える。この効果で自身の攻撃力が増加した場合、速度+10＆与ダメージ+1。［除去］"
    },
    {
      id: "073", no: "073", name: "レインオブクリムゾン", category: "attack", categoryLabel: "高頻度ATK",
      cost: "crimson", costLabel: "1(+1/回)", cd: 6, tags: ["即効"],
      desc: "攻撃力100%のダメージ。使用後、次回の使用マナ以上あれば即CTリセット(同ターン内は使用ごとに必要マナ+1、ターン終了でリセット)。［即効］"
    },
    {
      id: "074", no: "074", name: "ブラッドレター", category: "attack", categoryLabel: "高威力ATK",
      cost: 4, cd: 3, tags: [],
      desc: "相手に10ダメージを与える。相手の体力が最大体力の20%以下なら確定率100%になる。"
    },
    {
      id: "075", no: "075", name: "ブレイク", category: "obstruction", categoryLabel: "妨害・高命中ATK",
      cost: 4, cd: 3, tags: [], maxUses: 3,
      desc: "相手の特殊状態を1つ解除。3回目は［ワールドブレイク］に進化し全バフ・特殊状態を解除して「解除数×攻撃力100%」ダメージ（3回使用で［除外］）。"
    },
    {
      id: "076", no: "076", name: "崩壊-Ω", category: "special", categoryLabel: "終幕",
      cost: 7, cd: 0, tags: ["即効", "除去"],
      desc: "このターンが終了した時、即座に追加ターンを1回得る。［即効］［除去］"
    },
    {
      id: "077", no: "077", name: "ファントム・ツイン", category: "attack", categoryLabel: "多段階ATK・武装",
      cost: 0, cd: 4, tags: [], isMelee: true,
      desc: "初回使用時［即効］。［双剣］を装備し基礎攻撃力6・通常攻撃2回攻撃になる(毎ターンマナ-1)。再使用時は攻撃力150%ダメージ＋通常攻撃をさらに発動。"
    },
    {
      id: "078", no: "078", name: "千星を漕ぐ翼", category: "attack", categoryLabel: "高威力ATK・速攻",
      cost: 0, cd: 3, tags: [],
      desc: "次ターン終了時まで速度+80(毎ターン上昇値-10、被弾で消失)。次の自ターンの通常攻撃は「攻撃力100%+速度5%」のダメージ。"
    },
    {
      id: "079", no: "079", name: "ゴッズウォリアー", category: "buff", categoryLabel: "自己強化・武装",
      cost: 0, cd: 0, tags: ["即効", "除去"],
      desc: "［大剣］を装備し攻撃力10の1回攻撃・防御+1・毎ターン体力+3（任意破棄可）。ペナルティ：毎ターン最大体力-1（破棄後も継続）。［即効］［除去］"
    },
    {
      id: "080", no: "080", name: "氷結", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 3, tags: [],
      desc: "このスキルと初期スキル以外の所持スキル全てをCT3にする。このCTが終了したスキルは次の一回のみ本来のCTが半減する。"
    },
    {
      id: "081", no: "081", name: "つらら落とし", category: "attack", categoryLabel: "攻撃スキル",
      cost: 0, cd: 6, tags: [],
      desc: "初期威力0・固有確定率0%。他スキルの残りCTが1消費されるごとに威力+1・固有確定率+8%（確定率上限80%）。発動時に上昇効果リセット。"
    },
    {
      id: "082", no: "082", name: "コールドスリープ", category: "buff", categoryLabel: "回復・強化",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "体力10回復し全スキルCT3(期間中通常攻撃不可・速度1)。CT終了時にデバフ全解除・最大体力+10＆10回復・他スキルの［除外］全解除。［除去］"
    },
    {
      id: "083", no: "083", name: "アイスメルティング", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "防御力-2。以降、自身の全スキルはスキル本来のCT以外の原因によるCTを1ターン消費するごとに追加でもう1ターン消費する。［除去］"
    },
    {
      id: "084", no: "084", name: "独裁政治", category: "special", categoryLabel: "自動・法則",
      cost: 0, cd: 0, tags: ["自動発動"],
      flavor: "かつては栄光を極めた集団も\n時を経ればその光は中に集まり\n他には何処までも暗い闇が降りるだろう",
      desc: "試合開始から自動発動。攻撃力×1.3・速度×1.2・プロパガンダ/扇動のCT-1。毎ロル終了時1d10で1が出ると相手の5番目スキルと入れ替わる（革命）。"
    },
    {
      id: "085", no: "085", name: "共産主義", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 4, tags: [],
      flavor: "行き過ぎた格差はやがて世を反転させ\nその格差を修正すべく一人の赤き瞳が立ち上がる\n今宵は、赤き鳥の旅立ちの時",
      desc: "発動時、自分と相手のステータス（体力・攻撃力・防御力・速度・確定率）を足して÷2（切り上げ）で再分配する。"
    },
    {
      id: "086", no: "086", name: "密告", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 0, tags: ["除去"],
      flavor: "今日も誰かが隣人を監視している\nその口は他人の人生を容易く崩壊させ\n自身もまた、別の口により崩壊する",
      desc: "相手が前回のターンで攻撃を行わなかった場合、相手の速度を永続で-20する。ペナルティ：戦闘開始から3ターンは使用できない。［除去］"
    },
    {
      id: "087", no: "087", name: "轟雷", category: "attack", categoryLabel: "妨害・ATK",
      cost: 3, cd: 2, tags: [], isMelee: false,
      desc: "確定率+30%。［攻撃力60%］のダメージを与え、1回被ダメ+5するデバフ状態［帯電］を3ターン付与する。"
    },
    {
      id: "088", no: "088", name: "劫羅来雷", category: "obstruction", categoryLabel: "妨害",
      cost: 3, cd: 3, tags: [],
      desc: "自身を2ターン、1回被ダメ+5の［帯電］状態にする。次ターンのはじめに自身が［帯電］状態なら、自身の［帯電］を相手に必ず移し、このターン確定率+30%。"
    },
    {
      id: "089", no: "089", name: "稲妻", category: "attack", categoryLabel: "妨害・多段階ATK",
      cost: 10, cd: 0, tags: ["除去"], isMelee: false,
      desc: "3ターンの間、ターンの終わりに雷を落として1の固定ダメージを与え、1回被ダメ+5する［帯電］状態を2ターン与える。［除去］"
    },
    {
      id: "090", no: "090", name: "刹那迅雷", category: "buff", categoryLabel: "自己強化",
      cost: 7, cd: 5, tags: ["即効"],
      desc: "3ターン、自分を1回被ダメ+5するデバフ状態［帯電］にする。このターン、速度+30・攻撃力+2・確定率+20%。［即効］"
    },
    {
      id: "091", no: "091", name: "インターステラー", category: "obstruction", categoryLabel: "妨害",
      cost: 5, cd: 5, tags: [],
      desc: "凄まじい重力で相手を押しつぶし、速度を1ターン0にする。2ターンの間、相手はスキルクールタイムが経過しない。"
    },
    {
      id: "092", no: "092", name: "虚無", category: "special", categoryLabel: "速攻・自動",
      cost: 0, cd: 0, tags: ["自動発動", "除去"],
      desc: "相手から影響を受けると相手のターンでも自動発動し、1回そのダメージや効果を無効にする。ペナルティ：戦闘開始時3ターン、毎ターンマナ-1。［除去］"
    },
    {
      id: "093", no: "093", name: "隕星の飛翼", category: "defense", categoryLabel: "跳躍",
      cost: 2, cd: 4, tags: [],
      desc: "次ターンのはじめまで［飛翔］（通常攻撃が当たらない）となる。初めて使用した時のみ、次ターンのはじめに落下して6ダメージを与える。"
    },
    {
      id: "094", no: "094", name: "エクリプス", category: "obstruction", categoryLabel: "妨害",
      cost: 5, cd: 3, tags: [],
      desc: "相手の上昇したステータスをランダムに一つ解除し、元に戻す。"
    },
    {
      id: "095", no: "095", name: "秩序", category: "buff", categoryLabel: "回復・マナ獲得",
      cost: 0, cd: 3, tags: [],
      desc: "体力を4回復・マナを2獲得し、低下した分の自分のステータスを全て元に戻す。ペナルティ：戦闘開始から5ターン経過時、対象が［全て］から［ランダムに一つ］に弱体化する。"
    },
    {
      id: "096", no: "096", name: "ドラゴンスレイヤー", category: "buff", categoryLabel: "自己強化・武装",
      cost: 10, cd: 0, tags: ["即効", "除去"],
      desc: "［大斧槍］を装備し攻撃力8の1回攻撃（通常攻撃にCT1付与）。何もせずターン終了時シールド+4＆次ターン［龍殺し］（防御無視10ダメ・シールド2以上で必中・与ダメ分シールド獲得）が使用可能。［即効］［除去］"
    },
    {
      id: "097", no: "097", name: "日蝕", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 4, cd: 0, tags: ["除去"],
      flavor: "大いなる陽炎は今日は不在である\n静寂なる白き星は大いなる陽炎を隠し\n地は一時暗闇へと堕ちる",
      desc: "4ターンの間、相手と自分双方に現在体力の5%（切り上げ）の継続ダメージを与え、速度を最終確定率÷3（切り上げ）分低下させる。［除外］"
    },
    {
      id: "098", no: "098", name: "大いなる過ち", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 4, cd: 0, tags: ["除去"],
      flavor: "かの青き光は地上を焼き尽くし\nその傷跡は永遠に等しい悠久の時が経っても\n後世へ残り続け蝕み続けるだろう",
      desc: "前ロールに相手が通常攻撃または攻撃スキルを発動していた場合、4ターンの間相手に2の固定ダメージ（防御無視）。効果終了時1d2で2が出ると1ターン回復無効を付与。［除去］"
    },
    {
      id: "099", no: "099", name: "神淵へ至る灼光", category: "obstruction", categoryLabel: "妨害スキル",
      cost: 0, cd: 6, tags: [],
      desc: "10ターン経過後に発動可。自身の体力を6回復し、2ターン毎ターン体力+3＆マナ+2を得る。相手のバフ・特殊状態をランダムに1つ解除し、2ターン回復不能とマナ獲得不能を付与。"
    },
    {
      id: "100", no: "100", name: "シャインウェーブ", category: "buff", categoryLabel: "強化・攻撃",
      cost: 2, cd: 4, tags: ["即効"],
      desc: "2ターンの間、自分がスキルを発動する度に体力を3回復し、回復した分に等しいダメージを相手に与える。［即効］"
    },
    {
      id: "101", no: "101", name: "シールドブースト", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["除去"],
      desc: "自身の現在の防御力×5だけ速度が永続で上昇する。［除去］"
    },
    {
      id: "102", no: "102", name: "奇妙な飲料", category: "buff", categoryLabel: "強化スキル",
      cost: 0, cd: 0, tags: ["即効", "除去"],
      desc: "自分のすべてのステータス（体力・最大体力・攻撃・防御・速度・確定率）を2倍にする。ペナルティ：自分は2ロール後に死亡する。［即効］［除去］"
    },
    {
      id: "103", no: "103", name: "背炎の陣", category: "obstruction", categoryLabel: "強化・妨害",
      cost: 0, cd: 5, tags: [],
      desc: "2ターンの間、お互いの確定率+20%。ペナルティ：2ターンの間、お互いはスキル（通常攻撃を除く）を使うと自身の攻撃力分のダメージを受け、その分だけ最大体力を失う。"
    },
    {
      id: "104", no: "104", name: "エンペラーズ・ガード", category: "defense", categoryLabel: "武装・防御",
      cost: 0, cd: 3, tags: [],
      desc: "近衛の兜・片手剣・片手盾を装備する（攻撃力6の1回攻撃・速度+15）。何もせず終了したターンは盾ガードで被ダメ-80%。再使用時に全スキルCTを1短縮し、このスキルは［除外］される。"
    }
  ];

  const skillMap = new Map();
  let customSkills = [];

  function rebuildMap() {
    skillMap.clear();
    for (const s of INITIAL_SKILLS) skillMap.set(s.id, s);
    for (const s of NUMBERED_SKILLS) skillMap.set(s.id, s);
    for (const s of customSkills) skillMap.set(s.id, s);
  }
  rebuildMap();

  async function loadCustomSkills() {
    try {
      const res = await fetch("./custom_skills.json", { cache: "no-store" });
      if (!res.ok) return 0;
      const arr = await res.json();
      if (!Array.isArray(arr)) return 0;
      customSkills = arr.filter((s) => s && s.id && s.name).map((s) => ({
        no: s.no || s.id,
        category: s.category || "attack",
        categoryLabel: s.categoryLabel || "カスタムスキル",
        cost: s.cost ?? 0,
        cd: s.cd ?? 0,
        tags: Array.isArray(s.tags) ? s.tags : [],
        desc: s.desc || "",
        customEffect: s.customEffect || null,
        ...s
      }));
      rebuildMap();
      return customSkills.length;
    } catch {
      return 0;
    }
  }

  function getJob(id) {
    return JOBS.find((j) => j.id === id) || JOBS[0];
  }

  function getSkill(id) {
    return skillMap.get(id) || null;
  }

  function getPoolSkills() {
    return [...NUMBERED_SKILLS, ...customSkills];
  }

  return {
    JOBS,
    INITIAL_SKILLS,
    NUMBERED_SKILLS,
    getJob,
    getSkill,
    getPoolSkills,
    loadCustomSkills,
    getCustomCount: () => customSkills.length
  };
})();
