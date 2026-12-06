'use strict';
const BunkerData = require('./data');
module.exports = (() => {
  const {sources,scenarioPool,rooms,roles,temper,sins,anomalies,penalties,actions,names} = BunkerData;
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const rand = (low, high) => low + Math.floor(Math.random() * (high - low + 1));
  const shuffle = list => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = rand(0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const labels = {
    profession:'Профессия', health:'Здоровье', character:'Характер', clothing:'Одежда',
    bag:'Багаж', about:'О себе', psychology:'Психологические особенности', location:'Знание о местонахождении',
    pass:'Пропуск', worldview:'Вундеркинд', task:'Секретное задание', legacy:'Дебаф прогрессии',
    sin:'Тёмный грех', anomaly:'Аномальное условие', action:'Карта действия'
  };
  const ordinary = ['profession','health','character','clothing','bag','about','psychology','location','pass','legacy'];
  const phases = {intro:'У шлюза',vote:'Голосование',shelter:'В бункере',end:'Эпилог'};
  const resources = {food:'Еда',water:'Вода',air:'Воздух',power:'Энергия',medicine:'Медицина',safety:'Защита',signal:'Связь',research:'Исследования'};
  const need = (condition, message) => { if (!condition) throw new Error(message); };
  const levelFor = xp => Math.min(5, Math.max(0, Math.floor(xp / 3)));
  const nicknameSegmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
  const nicknameKey=name=>name.normalize('NFC').replace(/ +/g,' ').toLowerCase();
  function nickname(value) {
    const name=typeof value==='string'?value.normalize('NFC').replace(/\p{Zs}/gu,' ').trim():'';
    const allowed=/^[\p{L}\p{M}\p{N}\p{Pd} _\u200c\u200d]+$/u;
    if(name.length>160 || !allowed.test(name) || !/[\p{L}\p{N}\p{Pd}_]/u.test(name)) {
      throw new Error('Введи никнейм: буквы, цифры, пробелы, дефисы или подчёркивания.');
    }
    const length=nicknameSegmenter?[...nicknameSegmenter.segment(name)].length:[...name].length;
    if(length>20) throw new Error('Никнейм должен быть не длиннее 20 символов.');
    return name;
  }
  const durations=[15,30,45,60,90,120,180];
  const steps={luck:[0,3,5,7,9,10], stealth:[0,20,35,50,65,80], stamina:[0,8,15,22,30,40]};
  const skillSet=value=>Object.fromEntries(Object.keys(steps).map(key=>[key,Math.min(5,Math.max(0,Math.floor(Number(value?.[key])||0)))]));
  function fatigueGain(person,amount) {
    const reduction=steps.stamina[person.skills?.stamina||0];
    if(person.human&&reduction) privateEvent(person,`Иммунитет к усталости сработал: нагрузка ${amount}, снижение ${reduction}%.`);
    return Math.min(100,person.fatigue+amount*(1-reduction/100));
  }
  const active = game => game.people.filter(person => person.status === 'active');
  const byId = (game,id) => game.people.find(person => person.id === id);
  const event = (game, title, detail, tone='normal') => {
    game.log.unshift({title, detail, tone, clock:game.clock, id:++game.eventId});
    game.log = game.log.slice(0,120);
  };
  const privateEvent = (person, text) => {
    person.messages.unshift(text);
    person.messages = person.messages.slice(0,12);
  };
  const passText = (game,person) => rooms.find(room=>room.id===person.pass)?.name || 'Передан';
  const strongRoles = new Set(['tech','code','med','agro','water','science']);
  function citizen(info, role, pass, scenario, others) {
    const tier = info.human ? levelFor(info.xp || 0) : 0;
    const young = Math.random() < 0.13 + tier * 0.025;
    const age = young ? rand(16,25) : rand(27,62);
    const years = young ? rand(1,Math.min(7,age-15)) : rand(Math.min(4+tier,age-19),Math.min(32,age-19));
    const character = pick(temper);
    const skills=skillSet(info.skills);
    const pct=steps.luck[skills.luck];
    const luckBase=pct?Math.ceil(100/pct):0;
    const misses=pct?Math.min(luckBase-1,Math.max(0,Math.floor(Number(info.luckMisses)||0))):0;
    const denominator=pct?luckBase-misses:0;
    const lucky=denominator>0 && rand(1,denominator)===1;
    const wellness = lucky || Math.random() < 0.25 + 0.085*tier;
    const anomaly = pick(anomalies);
    const wonder = young;
    const bag = character[0] === 'Вспыльчивый' && Math.random() < 0.45
      ? role.bag + '. Также в багаже назначенное ранее успокоительное.'
      : role.bag + (scenario.year>=2050 && Math.random()<0.45 ? '. Есть автономный терминал с офлайн-справочником.' : '.');
    const chronic = !wellness && Math.random()<0.07;
    const personalBag = chronic ? bag + ' В отдельном термочехле хранится запас назначенного инсулина.' : bag;
    const health = wellness
      ? 'В отличной физической и психологической форме. На недавнем осмотре существенных ограничений не выявили. Переносит обычную для своей работы нагрузку.'
      : role.health + (chronic ? ' Диабет требует регулярного наблюдения и сохранения холодовой цепи для личного запаса.' : '');
    const pairing = {tech:'code',code:'tech',med:'care',agro:'tech',log:'cook',water:'tech',guard:'care',science:'code',care:'med',cook:'log'};
    const partner = roles.find(candidate=>candidate.id===pairing[role.id] && others.includes(candidate.id)) || roles.find(candidate=>candidate.id==='tech');
    const plansByRole = {
      tech:['Ввести ротацию для осмотра приводов и насосов.','Вместе с агрономом вернуть теплице расчётный режим.','Проверить резервное питание до распределения дополнительных коек.'],
      code:['Вернуть управляющей станции сохранённую конфигурацию.','С инженером проверить совместимость резервных контроллеров.','Поднять аварийную радиолинию через штатный терминал, если он уцелел.'],
      med:['Провести осмотр жильцов и установить приоритет наблюдения.','Развернуть отдельную койку для заболевших.','Вместе со снабженцем проверить остаток медикаментов.'],
      agro:['Составить схему посевов с коротким сроком сбора.','С инженером проверить подачу воды и освещение теплицы.','Вести журнал урожайности и вовремя менять приоритет культур.'],
      log:['Сверить маркировку запасов с ведомостями.','Организовать перенос найденных грузов в две смены.','С поваром оценить, сколько недель выдержит текущий рацион.'],
      water:['Проверить резервуар на следы протечки.','С инженером восстановить штатную насосную линию.','Ввести учёт воды отдельно для кухни и теплицы.'],
      guard:['Развести графики дежурств и прохода в наружный сектор.','С техником проверить датчики доступа.','Установить очередь приёма людей у шлюза.'],
      science:['Проверить согласованность показаний двух датчиков.','Поставить повторное наблюдение за угрозой из защищённого отсека.','Вместе с программистом сверить журналы наблюдений.'],
      care:['Составить посменный график с гарантированным отдыхом.','С врачом выделить место для восстановления заболевших.','Вести реестр пропусков и ответственности за отсеки.'],
      cook:['Проверить холодовую цепь и использовать запасы по срокам.','Рассчитать порции на ближайшую неделю.','С агрономом подобрать культуры, которые разгрузят склад.']
    };
    return {
      id:info.id,name:info.name,human:info.human, skills, luck:{pct,denominator,lucky,next:lucky?0:pct?misses+1:misses}, role:role.id, age, years, tier, health, wellness, chronic, character, anomaly, wonder,
      clothing:scenario.year>=2050 ? `${role.clothes}. Наружный слой рассчитан на условия «${scenario.weather}». Метка одежды показывает остаток заряда.` :
        `${role.clothes}. Поверх — доступная защита под условия «${scenario.weather}».`,
      bag:personalBag, supply:chronic ? 4 : 2, pass, sin:pick(sins), action:pick(actions), actionUsed:false,
      status:'active', influence:0, assistUsed:false, queryUsed:false, messages:[], fatigue:0, busy:false, revealed:[],
      partner:partner.name, location:`${role.location}, на уцелевшем подъездном пути к комплексу. (Без владельца поиск потребует дополнительную смену, две единицы энергии и утомит всю экспедицию.)`,
      task:`Удержи доступ к отсеку «${rooms.find(room=>room.id===pass).name}» до входа и помоги закончить любую работу в нём. Раскрывай условие только в последнем голосовании при утверждённой вместимости.`,
      plans:[...plansByRole[role.id], 'Передать своё знание о внешнем объекте и провести группу туда, если снабжение проседает.', `Помочь по проекту «${scenario.research}» после инструктажа и сверь результат с напарником.`]
    };
  }
  function newGame(config, participants) {
    const scenarioList=scenarioPool(config.catalog);
    const scenario = config.scenario && scenarioList.find(s=>s.title===config.scenario) || pick(scenarioList);
    const count = config.mode==='live' ? participants.length : Math.max(4,Math.min(10,Number(config.count)||8));
    const roleList = shuffle(roles.filter(r=>!['tech','code'].includes(r.id)));
    const foodOrWater = roleList.find(r=>['agro','water'].includes(r.id));
    const essentials = [roles[0],roles[1],foodOrWater,roles.find(r=>r.id==='med')];
    const roster = shuffle([...essentials,...roleList.filter(r=>!essentials.includes(r)).slice(0,Math.max(0,count-4))]).slice(0,count);
    const botNames = shuffle(names).filter(name=>!participants.some(p=>p.name===name));
    const passes = shuffle(rooms.slice(0,count).map(room=>room.id));
    const people = Array.from({length:count}, (_, index)=>{
      const info = participants[index] || {id:`bot-${index}`, name:botNames[index-participants.length],human:false,xp:0};
      if (info.human && levelFor(info.xp) > 0 && !strongRoles.has(roster[index].id) && Math.random()<levelFor(info.xp)*0.12) {
        const upgrade = roster.findIndex((role,at)=>at>=participants.length && strongRoles.has(role.id));
        if (upgrade>=0) [roster[index],roster[upgrade]]=[roster[upgrade],roster[index]];
      }
      return info;
    }).map((info,index)=>citizen(info,roster[index],passes[index],scenario,roster.map(r=>r.id)));
    for(const person of people) {
      const match=people.find(peer=>peer!==person && roles.find(role=>role.id===peer.role)?.name===person.partner) || pick(people.filter(peer=>peer!==person));
      person.taskPartner=match?.id;
      person.taskRoom=person.pass;
      person.task=`Проведи участника ${match?.name} в бункер. Затем вместе восстановите отсек «${rooms.find(room=>room.id===person.pass).name}» до 100%. Открывай задание только в последнем голосовании.`;
      if(person.luck.pct) privateEvent(person,`Удача · 1:${person.luck.denominator}. ${person.luck.lucky?'Навык сработал: выпало отличное здоровье. Серия сброшена.':'Навык не сработал. В следующей партии знаменатель уменьшится на 1.'}`);
    }
    const minutes=durations.includes(Number(config.minutes))?Number(config.minutes):30;
    const game = {
      id:config.id, mode:config.mode, host:participants[0].id, scenario, people, phase:'intro', log:[],
      capacity:4, votes:{}, round:0, clock:0, danger:0, limit:rand(3,12), eventId:0,
      aggression:0, endAt:0, deadline:Date.now()+minutes*60000, minutes, scene:{kind:'calm',title:'У стола',detail:'Выжившие раскладывают карточки на стальном столе. За спиной тяжёлая дверь шлюза.'},
      double:[], blocked:[], expansion:[], admission:[], version:2, firstOut:null, entered:[],
      shifts:0, stores:{food:60,water:58,air:73,power:61,medicine:45,safety:45,signal:0,research:0},
      modules:rooms.map(room=>({...room,open: !passes.includes(room.id), progress:0, jobs:0})),
      evidence:false, reserveTest:false, accessVotes:{}, explorations:[], outside:[], endReason:'',
      duration:Math.max(30,Math.min(240,Number(config.duration)||90)), moves:0, searched:[], debrief:[]
    };
    event(game,'У наружного шлюза', `У комплекса собрались ${people.length} претендентов. Первичный расчёт подтверждает четыре койки. У каждого пропуск в отдельный сектор.`);
    for(const bot of people.filter(person=>!person.human).slice(0,2)) {
      bot.revealed.push('profession');
      event(game,`${bot.name} представился`,profileText(game,bot).profession);
    }
    return game;
  }
  function scene(game,kind,title,detail) {
    game.scene={kind,title,detail};
  }
  function stockText(person,key) {
    const loss=person.losses?.[key];
    if(loss?.hidden&&!loss.discovered) return loss.before;
    return person[key] || (key==='bag'?'Багаж отсутствует.':'Защитная одежда отсутствует.');
  }
  function profileText(game,person) {
    const role=roles.find(role=>role.id===person.role);
    const wonder = person.wonder ? 'Быстро осваиваешь новые инструкции, переключаешься между задачами и замечаешь несогласованные измерения. В исследовательском центре можешь работать после короткого обучения и координировать напарника. Твой личный соблазн — управлять чужими решениями из-за кулис. Раскрытие может вызвать вопросы о доверии; проверяемый результат остаётся в журнале. Показывай карту только под угрозой собственного исключения.' : '';
    return {
      profession:`${role.name} · ${person.age} лет · ${person.years} лет практики. ${role.work}`,
      health:person.health, character:`${person.character[0]}. ${person.character[1]}.`,
      clothing:stockText(person,'clothing'), bag:stockText(person,'bag'),
      about:`До катастрофы работал(а) в регионе «${game.scenario.place}». В паре особенно полезен специалист «${person.partner}».`,
      psychology:person.character[2], location:person.location, pass:passText(game,person),
      legacy:person.tier ? penalties[person.tier-1][1] : '', worldview:wonder, task:person.task,
      sin:person.sin, anomaly:person.anomaly, action:`${person.action[1]}. ${person.action[2]}`
    };
  }
  const coverCrew = game => active(game).filter(person=>person.human);
  const ballotCrew = game => active(game).filter(person=>!game.blocked.includes(person.id));
  const canTouch=key=>['bag','clothing'].includes(key);
  const isFinal = game => game.phase==='vote' && active(game).length <= game.capacity+1;
  const facingExit = (game,person) => game.phase==='vote' && (Object.values(game.votes).includes(person.id) ||
    botPreferences(game).some(vote=>vote.target===person.id));
  function utility(game,person) {
    const crew=active(game);
    const roleset=new Set(crew.map(member=>member.role));
    let value = ({tech:77,code:67,med:75,agro:68,log:61,water:70,guard:58,science:60,care:56,cook:58})[person.role];
    if (['tech','code'].includes(person.role) && roleset.has('tech') && roleset.has('code') && game.capacity<6) value+=9;
    if (person.role==='agro' && roleset.has('tech')) value+=8;
    if (person.role==='water' && roleset.has('agro')) value+=7;
    if (person.role==='med' && roleset.has('log')) value+=6;
    if (person.revealed.includes('worldview')) value+=23;
    value+=person.years/3 + (person.wellness?7:0) - (person.tier ? penalties[person.tier-1][2] : 0);
    if (person.revealed.includes('location')) value+=6;
    if (person.bag) value+=4;
    value+=person.influence;
    if (person.chronic) value-=8;
    return value;
  }
  function botPreferences(game) {
    const crew=active(game);
    return crew.filter(person=>!person.human).map(person=>{
      const choices=ballotCrew(game).filter(target=>target.id!==person.id)
        .map(target=>({target:target.id, value:(target.revealed.includes('profession') ? 55 + ({tech:22,code:12,med:20,agro:13,water:15,log:6,guard:3,science:5,care:4,cook:3}[target.role] || 0) : 55) + (target.revealed.includes('health') ? (target.wellness?7:-3) : 0) + (target.revealed.includes('location')?6:0) + (target.revealed.includes('bag')?4:0) + target.influence + ((game.people.indexOf(target)+game.people.indexOf(person)*3+game.round*3)%17)-8}))
        .sort((a,b)=>a.value-b.value);
      return {id:person.id,target:choices[0]?.target};
    });
  }
  function canExpand(game) {
    const crew=active(game);
    const engineer=crew.find(person=>person.role==='tech');
    const programmer=crew.find(person=>person.role==='code');
    if (!engineer || !programmer || crew.length<5 || game.capacity>=6) return 0;
    if (game.capacity===4) return 5;
    const stable=game.reserveTest && game.stores.air>=66 && game.stores.water>=55 && game.stores.food>=55 && game.stores.power>=55;
    const experience=engineer.years+programmer.years>=11 && [engineer,programmer].some(person=>person.age>=25);
    return crew.length>=6 && stable && experience && game.danger < game.limit-1 ? 6 : 0;
  }
  function bump(game,title,detail,amount=1) {
    game.danger=Math.min(game.limit,game.danger+amount);
    event(game,title,detail,'alert');
    if(/драка|угроза|спор|срыв|авари/i.test(title)) scene(game,/драка|срыв|спор/i.test(title)?'threat':'alarm',title,detail);
    if (game.danger===game.limit) {
      const reason=pick([
        `После нескольких тревог группа оставила внешний проход в режиме проверки. Финальный сбой — ${game.scenario.hazard} — застал всех у двери. Внутренний проход заблокировался, а резервный маршрут никто не подготовил.`,
        `Пока участники делили ответственность, сработал последний сигнал: ${game.scenario.hazard}. Люди бросились в один переход. Связь между отсеками оборвалась и резервное питание отсекло выход.`,
        `Шлюз перевели на ручной режим, но спор о том, чей пропуск нужен первым, продолжался. Последняя авария — ${game.scenario.hazard} — закрыла путь обратно. Комплекс прекратил отвечать.`
      ]);
      for (const person of active(game)) person.status='dead';
      for (const person of game.people.filter(p=>p.status==='outside')) person.status='dead';
      finish(game,reason);
    }
  }
  function advance(game, rate, context) {
    game.clock+=Math.max(1,rate);
    game.moves++;
    if (game.phase==='vote' && game.moves%3===0 && Math.random() < 0.24 + game.aggression*0.06) {
      const crew=active(game);
      const touchy=crew.find(person=>person.character[0]==='Вспыльчивый')||pick(crew);
      const target=pick(crew.filter(person=>person!==touchy))||touchy;
      game.aggression=Math.min(8,game.aggression+1);
      const severe = game.aggression>=4 && game.moves%2===0;
      const motive = touchy.tier>=3 ? 'говорит, что следующая проверка его здоровья лишит его места' :
        touchy.role==='tech' ? 'напоминает, что дополнительное место держится на его работе' :
        touchy.role==='log' ? 'боится, что его отправят наружу сразу после вскрытия схемы складов' :
        'боится потерять свой пропуск и остаться у наружного шлюза';
      if (severe && touchy.character[0]==='Вспыльчивый' && touchy!==target && Math.random()<0.25) {
        target.status='dead';
        delete game.votes[target.id];
        for (const id of Object.keys(game.votes)) if (game.votes[id]===target.id) delete game.votes[id];
        ensureCapacity(game);
        bump(game,'Драка у стола',`${touchy.name} ${motive}. В споре появилось лезвие. ${target.name} тяжело ранен(а), помощь запоздала. Директор перезапускает проверку шлюза.`,2);
        if(game.phase==='vote' && active(game).length<=game.capacity) enter(game);
      } else {
        bump(game,severe?'Голосование на грани срыва':'Спор у шлюза',
          `${touchy.name} ${touchy.character[3]} и ${motive}. ${target.name} требует закончить «${context}» до следующей сирены. ${severe?'Дежурный замечает лезвие на столе.':'Директор фиксирует рост напряжения.'}`);
      }
    }
  }
  function ensureCapacity(game) {
    if (game.capacity<=4) return;
    if (!active(game).some(p=>p.role==='tech') || !active(game).some(p=>p.role==='code')) {
      game.capacity=4;
      game.expansion=[];
      event(game,'Резерв отключён','Один из специалистов выбыл. Подтверждённая вместимость снова четыре койки.','alert');
    }
  }
  function beginVote(game) {
    game.phase='vote';
    game.round++;
    game.votes={};
    const queued=active(game).filter(p=>p.queuedAction);
    game.double=queued.filter(p=>p.queuedAction==='double').map(p=>p.id);
    game.blocked=[...new Set(queued.filter(p=>p.queuedAction!=='double').map(p=>p.queuedAction).filter(id=>active(game).some(p=>p.id===id)))].slice(0,Math.max(0,active(game).length-2));
    for(const p of queued) p.queuedAction=null;
    game.expansion=[];
    game.aggression=Math.max(0,game.aggression-1);
    game.endAt=Math.min(game.deadline||Infinity,Date.now()+game.duration*1000);
    for (const p of active(game).filter(p=>!p.human)) {
      const key=!p.revealed.includes('profession') ? 'profession' : pick(ordinary.filter(key=>!p.revealed.includes(key) && profileText(game,p)[key]));
      if (key) p.revealed.push(key);
    }
    event(game,`Бюллетень №${game.round}`,`Мест ${game.capacity}. При равном счёте между кандидатами сработает жеребьёвка. Пропущенный голос считается воздержанием. Таймер — ${game.duration} секунд.`,'alert');
    if (game.round===1) {
      const p=pick(active(game));
      event(game,'Директор обнаружил аномалию','Датчики зафиксировали отклонение. Личные данные закрыты; нужна повторная проверка.');
    }
    if (game.round%2===0) {
      event(game,'Анонимная запись директора','Обнаружено расхождение в архиве. Содержание личного досье закрыто.');
    }
  }
  function debate(game,person,target,text,kind) {
    const reply=target && target.status==='active' && target.id!==person.id ? target :
      active(game).find(member=>!member.human && member.id!==person.id);
    const response=reply && !reply.human ? ` ${reply.name} ${reply.character[3]}. «${botLine(game,reply,person,kind)}»` : '';
    event(game,`${person.name} · ${kind}`,text+response);
  }
  function botLine(game,reply,person,kind) {
    const role=roles.find(item=>item.id===reply.role);
    if(kind==='Открытая карта') return pick([
      `Я отвечаю за «${role.name}». Кто подхватит твою смену, если показания выйдут за норму?`,
      `Я могу начать с работы по своему профилю, если ${person.name} назовёт, что понадобится от остальных.`,
      `Запишем вклад в смены. При ${game.capacity} местах обещания надо чем-то подтверждать.`
    ]);
    if(kind==='Карта действия') return reply.character[0]==='Вспыльчивый' ?
      'Ты только что поменял расклад за всех. Дайте мне хотя бы закончить фразу.' :
      'Внесите изменение в журнал. Теперь назовите, кто возьмёт на себя последствия.';
    return reply.role==='agro' ? 'Сначала назовите, сколько еды даст каждая смена. Потом сравним обещания.' :
      reply.role==='med' ? 'Две минуты на спокойную проверку лучше, чем ещё один пострадавший.' :
      reply.role==='code' ? 'Резерв заработает только после проверки питания и контроллеров.' :
      'Назови конкретную работу, которую мы теряем вместе с пропуском.';
  }
  function outside(game,person) {
    const luck=rand(1,100) + (person.bag?8:0) + (person.wellness?7:0) + (person.revealed.includes('location')?8:0)-game.danger*4;
    const situation = luck>78 ? 'нашёл укрытие и оставил аварийную метку' : luck>40 ? 'добрался до временного укрытия, но ресурс связи ограничен' : 'не вернулся на контрольный сеанс связи';
    const detail=`Снаружи — ${game.scenario.weather}; у комплекса отмечено: ${game.scenario.hazard}. ${person.name} ${situation}. ${person.pass?'Пропуск остался с владельцем.':'Пропуск остался у группы.'}`;
    game.outside.push({id:person.id,luck,situation});
    event(game,`Снаружи · ${person.name}`,detail,'alert');
  }
  function settle(game, timedOut=false) {
    if (game.phase!=='vote') return;
    if(timedOut) {
      const missing=coverCrew(game).filter(p=>!game.votes[p.id]).length;
      if(missing) {
        bump(game,'Время вышло',`Пропущено голосов: ${missing}. Из-за задержки снаружи меняется обстановка.`);
        if(game.phase==='end') return;
      }
    }
    const crew=active(game);
    if(crew.length<=game.capacity) {enter(game);return;}
    const bot=crew.find(person=>!person.human&&!person.actionUsed&&['block','double'].includes(person.action[0])&&facingExit(game,person));
    if(bot && Math.random()<0.25) {
      if(bot.action[0]==='block'&&!game.blocked.includes(bot.id)&&ballotCrew(game).length>2) {
        card(game,bot,bot);
      } else if(bot.action[0]==='double') card(game,bot,null);
      if(game.phase!=='vote') return;
    }
    const valid=ballotCrew(game);
    const tallies=Object.fromEntries(valid.map(person=>[person.id,0]));
    for (const [id,target] of Object.entries(game.votes)) {
      if(Object.hasOwn(tallies,target)) tallies[target]+=game.double.includes(id)?2:1;
    }
    for (const vote of botPreferences(game)) if (Object.hasOwn(tallies,vote.target)) {
      tallies[vote.target]+=game.double.includes(vote.id)?2:1;
    }
    const most=Math.max(...Object.values(tallies));
    const tied=valid.filter(person=>tallies[person.id]===most);
    const out=pick(tied);
    event(game,'Подсчёт',valid.map(p=>`${p.name} — ${tallies[p.id]}`).join(', ')+
      `.${tied.length>1?' Равный счёт, исход определила жеребьёвка.':''} ${out.name} покидает группу.`,'alert');
    out.status='outside';
    game.firstOut ||= out.id;
    if (out.pass && (out.offerPass || (!out.human && out.character[0]==='Договороспособный'))) {
      const successor=active(game).find(person=>person.id===out.offerPass)||active(game)[0];
      const mod=game.modules.find(room=>room.id===out.pass);
      mod.open=true;
      event(game,'Пропуск оставлен',`${out.name} передаёт ${successor.name} доступ в «${mod.name}».`);
      out.pass=null;
    }
    outside(game,out);
    ensureCapacity(game);
    if(active(game).length>game.capacity) beginVote(game);
    else enter(game);
  }
  function expireGate(game) {
    for(const member of game.people) member.status='dead';
    game.closedByTime=true;
    game.gateUsedAt=game.deadline;
    const detail='Общий таймер обнулился до входа. Защитная автоматика заблокировала шлюз. Претенденты остались перед дверью и погибли под ударом катастрофы.';
    scene(game,'alarm','Шлюз заблокирован',detail);
    finish(game,detail);
  }
  function enter(game) {
    if(game.deadline && Date.now()>=game.deadline) {expireGate(game);return;}
    for(const person of active(game)) if(person.queuedAction) {
      game.stores.safety=Math.min(100,game.stores.safety+12);
      person.queuedAction=null;
      event(game,'Карта сработала на входе',`${person.name} добавляет группе 12 защиты.`,'good');
    }
    game.gateUsedAt=Date.now();
    game.entered=active(game).map(p=>p.id);
    for(const person of active(game)) if(!person.bluffed&&person.revealed.length>0) person.honestEntry=true;
    scene(game,'calm','Группа в бункере','Совещание продолжается у стола. На нём лежат схема отсеков и график работ.');
    game.phase='shelter';
    game.endAt=0;
    game.clock+=8;
    for (const person of active(game)) if(person.pass) game.modules.find(room=>room.id===person.pass).open=true;
    event(game,'Внутренний шлюз закрыт', `Вошли: ${active(game).map(p=>p.name).join(', ')}. Запланируйте работы на первые восемь смен. Группа расходует ресурсы каждый раз, когда смена заканчивается.`,'good');
  }
  function finish(game,reason) {
    game.phase='end';
    game.gateUsedAt||=Date.now();
    game.endAt=0;
    game.endReason=reason;
    const survivors=game.people.filter(p=>['active','survived'].includes(p.status));
    game.outcome=survivors.length===0?'Никто не выжил':survivors.length===game.people.length?'Выжили все':'Выжила часть группы';
    game.debrief=game.people.map(p=>({
      name:p.name,status:['active','survived'].includes(p.status)?'Выжил(а)':'Погиб(ла)',
      detail:p.status==='survived'?'Добрался до убежища снаружи.':p.status==='active'?'Остался в составе группы.':(game.outside.find(entry=>entry.id===p.id)?.situation||'Выбыл внутри комплекса.'),
      sin:p.sin, task: p.doneTask?'Секретное задание выполнено.':'Секретное задание осталось невыполненным.'
    }));
    event(game,game.outcome,reason, survivors.length?'good':'alert');
  }
  function moduleStatus(game,room) {
    return room.progress>=100?'Исправен':room.open?'Ограничен':'Закрыт';
  }
  const roomPerson = (game,room) => active(game).find(person=>person.pass===room.id);
  function work(game, actor, args) {
    const room=game.modules.find(room=>room.id===args.room);
    const worker=byId(game,args.worker);
    const partner=args.partner ? byId(game,args.partner) : null;
    need(room && worker?.status==='active' && !worker.busy,'Нужен свободный участник.');
    need(!worker.human || worker.id===actor.id,'Каждый живой участник назначает себя.');
    need(!args.partner || (partner && partner!==worker && partner.status==='active' && !partner.busy && !partner.human),'Напарником можно назначить только свободного бота. Игрок может сам выбрать тот же отсек.');
    need(room.jobs<2,'В отсеке уже работают две бригады.');
    if (worker.tier>=4 && !partner) need(room.jobs>0 || !['store','air','lab'].includes(room.id),'В этом отсеке по твоему дебафу нужен напарник.');
    if(!room.open) {
      need(room.id!=='lab' || worker.wonder || ['tech','science','code'].includes(worker.role),'Закрытой лаборатории нужен техник, исследователь, программист или вундеркинд.');
      need(game.stores.power>=9,'Для обхода закрытого сектора нужно 9 энергии.');
      game.stores.power-=9;
      room.open=true;
      worker.fatigue=fatigueGain(worker,18);
      event(game,'Аварийный доступ',`${worker.name} потратил(а) часть смены и энергии на открытие сектора «${room.name}». Без владельца пропуска работа началась с задержкой.`,'alert');
    }
    const crew=active(game);
    const engineer=crew.some(p=>p.role==='tech');
    const competence = worker.role===room.skill || (room.id==='cold'&&worker.role==='cook') || (room.id==='agro'&&worker.role==='tech');
    const specialist=competence || partner?.role===room.skill;
    const science = room.id==='lab' && (worker.wonder || partner?.wonder || specialist || (worker.years>=10 && partner));
    const owner=roomPerson(game,room);
    const fatigue=worker.fatigue/5+Math.max(0,worker.tier-1)*3;
    let progress=(specialist?48:26)+(partner?13:room.jobs?9:0)+(owner===worker||owner===partner?8:0)+rand(2,12)-fatigue;
    if(room.id==='lab') progress=science?progress+19:progress*0.47;
    if(room.id==='radio' && !crew.some(p=>p.role==='code')) progress*=0.63;
    if(room.id==='agro' && !engineer) progress*=0.65;
    progress=Math.max(8,Math.round(progress));
    const previous=room.progress;
    room.progress=Math.min(100,room.progress+progress);
    let production=room.progress>=100?(specialist?30:23):Math.ceil(progress/4);
    if(room.id==='agro' && !engineer) production=Math.floor(production*0.37);
    if(room.id==='lab') production=science? Math.ceil(progress*0.69):Math.ceil(progress/4);
    const completed=previous<100 && room.progress===100;
    game.stores[room.resource]=Math.min(100,game.stores[room.resource]+production);
    if(room.id==='cold') game.stores.medicine=Math.min(100,game.stores.medicine+8);
    if(room.id==='hab') worker.fatigue=Math.max(0,worker.fatigue-28);
    else worker.fatigue=fatigueGain(worker,15);
    if(room.id==='med') for(const p of crew) if(p.chronic && p.supply<4) p.supply++;
    if(room.id==='lab'&&completed&&science) {
      game.evidence=true;
      event(game,'Исследование подтверждено',`${game.scenario.research}. Результат подтверждён независимыми показаниями, которые сохранились в журнале.`,'good');
    }
    if(room.id==='lab'&&room.progress===100&&science&&!game.evidence) {
      game.evidence=true;
      event(game,'Проверка лаборатории завершена',game.scenario.research,'good');
    }
    worker.busy=true;
    if(partner) {
      partner.busy=true;
      partner.fatigue=fatigueGain(partner,11);
    }
    room.workers ||= [];
    for(const p of [worker,partner].filter(Boolean)) if(!room.workers.includes(p.id)) room.workers.push(p.id);
    for(const p of crew) if(!p.doneTask && p.taskRoom===room.id && room.progress===100 &&
        room.workers.includes(p.id) && room.workers.includes(p.taskPartner) && crew.some(peer=>peer.id===p.taskPartner)) {
      p.doneTask=true;
      privateEvent(p,'Секретное задание выполнено. Начислено очко прокачки, оно сохранится в профиле.');
    }
    room.jobs++;
    advance(game,4,'работы');
    event(game,`${room.name} · ${moduleStatus(game,room)}`,`${worker.name}${partner?' и '+partner.name:''}: ${room.id==='lab'?game.scenario.research:room.task}. Ход работы +${room.progress-previous}%, ${resources[room.resource].toLowerCase()} +${production}.${room.id==='agro'&&!engineer?' Без инженера теплица даёт около 37% нормы.':''}`,'good');
  }
  function expedition(game,person,target) {
    need(target && (target===person || target.revealed.includes('location')),'Сначала владелец должен раскрыть координаты.');
    const key=target.id;
    need(!game.searched.includes(key),'Эта точка уже обследована.');
    const ownerAvailable=target.status==='active' && (target===person || !target.human && !target.busy);
    const extra= ownerAvailable ? 0 : 2;
    need(game.stores.power>=6+extra,'Недостаточно энергии для выхода.');
    game.stores.power-=6+extra;
    if (!ownerAvailable) for(const p of active(game)) p.fatigue=fatigueGain(p,8);
    if(target!==person && ownerAvailable) target.busy=true;
    person.busy=true;
    const refill=target.role==='med'?'medicine':target.role==='water'?'water':target.role==='code'?'signal':'food';
    game.stores[refill]=Math.min(100,game.stores[refill]+rand(15,27));
    game.searched.push(key);
    game.explorations.push({name:target.name,ownerAvailable});
    advance(game,extra?12:6,'экспедиция');
    event(game,'Выход наружу',`${person.name} обследует точку: ${roles.find(p=>p.id===target.role).location}. ${ownerAvailable?'Владелец координат провёл группу коротким путём.':'Без владельца группа потеряла дополнительное рабочее время и две единицы энергии.'} Привезли запас: ${resources[refill].toLowerCase()}.`,'good');
    if(Math.random()<(ownerAvailable?0.12:0.28)) bump(game,'Тревога на маршруте',`Экспедиция столкнулась с угрозой: ${game.scenario.hazard}.`);
  }
  function nextShift(game) {
    game.shifts++;
    game.clock+=18;
    const crew=active(game);
    const consumption=Math.ceil(crew.length*1.6)+2;
    const stable=type=>game.modules.some(room=>room.resource===type&&room.progress===100);
    const farm=stable('food')?(crew.some(p=>p.role==='tech')?8:3):0;
    const deltas={food:farm-consumption,water:(stable('water')?9:0)-consumption,air:(stable('air')?9:0)-consumption,power:(stable('power')?11:0)-consumption};
    for (const [key,delta] of Object.entries(deltas)) game.stores[key]=Math.max(0,Math.min(100,game.stores[key]+delta));
    for (const p of crew) {
      if(p.chronic || p.tier>=3) {
        if(p.supply>0) p.supply--;
        else if(game.stores.medicine>=7) game.stores.medicine-=7;
        else p.fatigue=fatigueGain(p,20);
      }
      if(p.tier===5 && game.stores.medicine<10) p.fatigue=fatigueGain(p,14);
      p.fatigue=Math.max(0,p.fatigue-(p.busy?12:25));
      p.busy=false;
    }
    for (const room of game.modules) room.jobs=0;
    event(game,`Смена ${game.shifts} завершена`,`Группа использовала запасы. ${Object.entries(deltas).map(([key,value])=>`${resources[key]} ${value>=0?'+':''}${value}`).join(' · ')}.`);
    const deficient=Object.keys(deltas).filter(key=>game.stores[key]===0);
    if(deficient.length) bump(game,'Критический дефицит',`Иссяк запас: ${deficient.map(key=>resources[key]).join(', ')}.`);
    if(game.phase==='end') return;
    const mitigation=game.evidence && game.stores.signal>=38;
    if(Math.random()<(mitigation?0.12:0.27) || game.shifts===3) {
      const safe=game.stores.safety>=65||stable('air')||mitigation;
      if(safe) {
        game.stores.safety=Math.max(35,game.stores.safety-12);
        event(game,'Шлюз выдержал',`Снаружи отмечено: ${game.scenario.hazard}. Подготовленные отсеки и дежурные удержали проход.`);
      } else bump(game,'Внешняя угроза',`К комплексу подошла опасность: ${game.scenario.hazard}. Директор предлагает срочно заняться защитой и вентиляцией.`);
    }
    if(game.phase==='end') return;
    if(game.shifts>=8) resolveSurvival(game);
  }
  function resolveSurvival(game) {
    const core=Math.min(game.stores.food,game.stores.water,game.stores.air,game.stores.power);
    const quality=(Object.values(game.stores).reduce((a,b)=>a+b)/8) + (game.evidence?16:0) - game.danger*3;
    for(const p of game.people) {
      if(p.status==='outside') {
        const record=game.outside.find(e=>e.id===p.id);
        const rescue=game.evidence && game.stores.signal>=38 ? 27 : 0;
        p.status=record.luck+rescue+rand(-12,10)>=72?'survived':'dead';
      } else if(p.status==='active' && core<23 && rand(5,85)>quality+p.years/2-p.fatigue/3) p.status='dead';
    }
    const reason=game.evidence ?
      `Исследовательский центр закончил работу: ${game.scenario.research.toLowerCase()}. ${game.stores.signal>=38?'Группа передала результаты наружу и попыталась найти исключённых.':'Результаты сохранили внутри комплекса. Связь не позволила провести полноценную поисковую операцию.'}` :
      `Через восемь смен запас самого дефицитного ресурса составил ${core}%. Исследование осталось незавершённым. Выживание зависело от подготовленных отсеков, запасов и отдельных укрытий снаружи.`;
    finish(game,reason);
  }
  function opportunity(person) {
    return person.years/3 + (person.wellness?14:0) + (person.role==='guard'?8:0) - person.fatigue/4 - (person.tier||0)*2;
  }
  function takeItem(game,person,target,key,hidden) {
    const before=target[key];
    need(before,'У участника уже нет этой вещи.');
    person[key]=[person[key],before].filter(Boolean).join(' · ');
    target[key]='';
    if(key==='bag') {
      person.supply+=target.supply;
      target.supply=0;
    }
    target.losses||={};
    target.losses[key]={hidden,before,discovered:!hidden};
    if(hidden) privateEvent(person,`Скрытность сработала. Получено: «${labels[key]}». Остальные получат сведения только после проверки самой вещи.`);
    else {
      const detail=`${person.name} забирает у ${target.name} «${labels[key]}». Все присутствующие видели, кто это сделал.`;
      scene(game,'gear','Спор из-за вещей',detail);
      event(game,'Вещи отобраны',detail,'alert');
      game.aggression=Math.min(8,game.aggression+2);
    }
  }
  function card(game,person,target) {
    need(!person.actionUsed,'Карта уже использована.');
    const [cardId,title]=person.action;
    const chosen=target?.status==='active'?target:person;
    let detail='';
    const field=cardId==='inspect'&&chosen!==person
      ?pick(ordinary.filter(key=>(!chosen.revealed.includes(key)&&profileText(game,chosen)[key]) ||
        (canTouch(key)&&chosen.losses?.[key]&&!chosen.losses[key].discovered))):null;
    if(field) {
      if(!chosen.revealed.includes(field)) chosen.revealed.push(field);
      if(chosen.losses?.[field]) chosen.losses[field].discovered=true;
      detail=`${chosen.name}, «${labels[field]}»: ${profileText(game,chosen)[field]}`;
    } else if(cardId==='transfer' && chosen!==person && chosen.bag) {
      takeItem(game,person,chosen,'bag',false);
      detail=`${person.name} получает багаж ${chosen.name}.`;
    } else if(['block','double'].includes(cardId) && game.phase==='intro') {
      person.queuedAction=cardId==='double'?'double':chosen.id;
      detail='Карта подготовлена к первому голосованию. Если голосования не будет, сработает бонус на входе.';
    } else if(cardId==='block' && game.phase==='vote' && !game.blocked.includes(chosen.id) && ballotCrew(game).length>2) {
      game.blocked.push(chosen.id);
      for(const [id,value] of Object.entries(game.votes)) if(value===chosen.id) delete game.votes[id];
      detail=`${chosen.name} защищён до окончания этого бюллетеня. Направленные против него голоса сняты.`;
    } else if(cardId==='double' && game.phase==='vote') {
      game.double.push(person.id);
      detail='Голос владельца карты учитывается дважды в этом бюллетене.';
    } else if(game.phase==='shelter') {
      game.stores.safety=Math.min(100,game.stores.safety+12);
      chosen.fatigue=Math.max(0,chosen.fatigue-12);
      detail=`Группа получила +12 защиты. Усталость ${chosen.name} снижена на 12.`;
    } else {
      game.aggression=Math.max(0,game.aggression-3);
      detail='Карта использована для вмешательства директора. Напряжение за столом снижено.';
    }
    person.actionUsed=true;
    debate(game,person,target,`${title}. ${detail}`,'Карта действия');
    if(game.phase==='vote') game.aggression=Math.min(8,game.aggression+1);
    advance(game,3,'действие карты');
  }
  function move(game,id,args) {
    if(game.deadline&&['intro','vote'].includes(game.phase)&&Date.now()>=game.deadline) {expireGate(game);return;}
    const person=byId(game,id);
    need(person?.human,'Участник не найден.');
    need(game.phase!=='end','Партия завершена.');
    if(args.round!=null && ['vote','close'].includes(args.type)) need(args.round===game.round,'Бюллетень уже сменился.');
    const actor=person.status==='active';
    const operator=actor || (game.host===id && coverCrew(game).length===0);
    const target=byId(game,args.target);
    if(args.type==='start') {
      need(game.phase==='intro' && actor,'Открытие доступно у шлюза.');
      need(!game.admission.includes(id),'Ты уже подтвердил готовность.');
      game.admission.push(id);
      const ready=game.admission.length>=coverCrew(game).length;
      event(game,'Готовность подтверждена',`${person.name} готов(а) закрыть этап знакомства.`);
      if(ready) {
        if(active(game).length>game.capacity) beginVote(game);
        else enter(game);
      }
    } else if(args.type==='speak') {
      need(actor,'Снаружи доступен только журнал.');
      const speech=typeof args.text==='string'?args.text.trim().slice(0,320):'';
      need(speech.length>=3,'Напиши аргумент хотя бы из трёх символов.');
      const evidence=person.revealed.some(key=>['profession','health','location','bag','pass','worldview'].includes(key));
      const concrete=/работ|смен|вода|воды|энерг|расход|запас|провер|вентил|отсек|теплиц|связ|ресурс/iu.test(speech);
      if(evidence && concrete && person.influence<9) {
        person.influence+=3;
        debate(game,person,target,`«${speech}» В журнале отмечен аргумент с опорой на открытую карту.`,'Аргумент');
      } else debate(game,person,target,`«${speech}»`,'Аргумент');
      advance(game,2,'аргумент');
    } else if(args.type==='take') {
      need(actor && target?.status==='active' && target!==person && !person.tookItem,'Выбери другого участника. Попытка доступна один раз за партию.');
      const key=args.item;
      need(canTouch(key) && target[key],'Выбери доступный багаж или одежду.');
      const stealth=steps.stealth[person.skills?.stealth||0];
      const hidden=rand(1,100)<=stealth;
      person.tookItem=true;
      if(!hidden && opportunity(person)<=opportunity(target)) {
        privateEvent(person,`Не удалось забрать вещь: ${target.name} удержал(а) её.${stealth?` Скрытность не сработала, шанс был ${stealth}%.`:''}`);
        const detail=`${person.name} тянется к вещам ${target.name}, но тот удерживает их. За столом все видели попытку.`;
        scene(game,'gear','Спор из-за вещей',detail);
        event(game,'Вещи остались у владельца',detail,'alert');
        advance(game,2,'спор из-за вещей');
        return;
      }
      if(stealth && !hidden) privateEvent(person,`Скрытность не сработала. Шанс скрытого действия был ${stealth}%.`);
      takeItem(game,person,target,key,hidden);
      if(!hidden) advance(game,3,'спор из-за вещей');
    } else if(args.type==='check') {
      need(actor && canTouch(args.item),'Проверить можно свой багаж или одежду.');
      if(person.losses?.[args.item]) {
        person.losses[args.item].discovered=true;
        privateEvent(person,`Проверка «${labels[args.item]}»: обнаружена пропажа.`);
      } else privateEvent(person,`Проверка «${labels[args.item]}»: вещи на месте.`);
    } else if(args.type==='bluff') {
      need(actor && ['intro','vote'].includes(game.phase) && !person.bluffed,'Блеф доступен один раз до входа.');
      person.bluffed=true;
      person.influence+=5;
      debate(game,person,null,'«У меня есть дополнительный запас, который поможет всем». Запись пока не подтверждена.','Заявление');
      advance(game,2,'заявление');
    } else if(args.type==='reveal' || args.type==='revealMany') {
      const fields=args.type==='reveal'?[args.key]:Array.isArray(args.keys)?[...new Set(args.keys)]:[];
      const allowed=key=>ordinary.includes(key) || key==='task'&&isFinal(game) || key==='worldview'&&facingExit(game,person);
      need(actor && fields.length>0 && fields.length<=14 && fields.every(key=>allowed(key)&&profileText(game,person)[key]&&!person.revealed.includes(key)),'Некоторые выбранные карты ещё нельзя открыть или они уже раскрыты.');
      const lines=[];
      for(const field of fields) {
        person.revealed.push(field);
        if(person.losses?.[field]) person.losses[field].discovered=true;
        lines.push(`${labels[field]}: ${profileText(game,person)[field]}`);
        if(field==='worldview') privateEvent(person,`Подсказка: в исследовательском центре сверь показания двух приборов. Проект: ${game.scenario.research}.`);
      }
      debate(game,person,null,lines.join(' · '),'Открытая карта');
      advance(game,fields.length+1,'раскрытие карт');
    } else if(args.type==='vote') {
      need(game.phase==='vote' && actor,'Бюллетень закрыт.');
      need(args.target==='pass-vote'||(target?.status==='active' && target!==person && !game.blocked.includes(target.id)),'Выбери доступного кандидата.');
      game.votes[id]=args.target;
      event(game,'Голос принят',`${person.name} ${args.target==='pass-vote'?'воздержался(лась)':'заполнил(а) бюллетень'}.`);
      advance(game,1,'подача бюллетеня');
    } else if(args.type==='close') {
      need(game.phase==='vote' && operator && coverCrew(game).every(p=>game.votes[p.id]),'Подсчёт доступен, когда все живые игроки внесли голос или вышло время.');
      settle(game);
    } else if(args.type==='expand') {
      need((game.phase==='intro'||game.phase==='vote') && actor,'Резерв согласуют до входа.');
      const number=canExpand(game);
      need(number>0,'Нужны инженер и программист. Для шестого места важны опыт, нагрузка, запасы и запас времени.');
      need(!game.expansion.includes(id),'Ты уже поддержал(а) этот резерв.');
      game.expansion.push(id);
      if(game.expansion.length>coverCrew(game).length/2) {
        game.capacity=number;
        game.expansion=[];
        game.reserveTest=true;
        game.stores.power=Math.max(0,game.stores.power-2);
        game.stores.air=Math.max(0,game.stores.air-2);
        event(game,`Подтверждено мест: ${number}`,'Инженер подтвердил работу резервной линии, программист сверил показания контроллеров. Воздух и питание выдержали пробный цикл.','good');
        if(game.phase==='vote'&&active(game).length<=game.capacity) enter(game);
      } else event(game,'Запрос на резерв',`${person.name} за расширение. Для подтверждения нужно большинство человеческих игроков среди оставшихся претендентов.`);
      advance(game,4,'проверка резерва');
    } else if(args.type==='offer') {
      need(['intro','vote'].includes(game.phase) && actor && person.pass && target?.status==='active' && target!==person,'Выбери, кому оставишь свой пропуск при исключении.');
      person.offerPass=target.id;
      event(game,'Предложено оставить пропуск',`${person.name} оставит свой пропуск ${target.name} при исключении, если тот ещё будет в группе.`);
      advance(game,1,'решение о пропуске');
    } else if(args.type==='card') {
      need(actor,'В стороне от группы карта недоступна.');
      card(game,person,target);
    } else if(args.type==='assist') {
      need(actor && !person.assistUsed && ['intro','vote'].includes(game.phase),'«Вмешательство» доступно один раз до входа.');
      person.assistUsed=true;
      game.aggression=Math.max(0,game.aggression-3);
      if(game.phase==='vote') game.endAt=Math.min(game.deadline||Infinity,game.endAt+15000);
      event(game,'Директор взял паузу','Директор просит отойти от стола и сверяет показания шлюза. Агрессия −3. В открытом бюллетене добавлено 15 секунд.','good');
      game.clock+=1;
    } else if(args.type==='query') {
      need(actor && !person.queryUsed && ['intro','vote'].includes(game.phase),'«Запрос ИИ» доступен один раз до входа.');
      const clue=target?.status==='active'&& target!==person ? target : pick(active(game).filter(p=>p!==person));
      person.queryUsed=true;
      privateEvent(person,`Директор, ограниченный доступ. По игроку ${clue.name}: ${utility(game,clue)>=73?'профиль хорошо дополняет текущий состав':'профиль потребует напарников или дополнительных ресурсов'}. ${clue.character[0]==='Вспыльчивый'?'Субъект часто повышает голос под давлением.':'Прямых признаков немедленной угрозы нет.'} Архивные имена закрыты.`);
      advance(game,2,'запрос директору');
    } else if(args.type==='work') {
      need(game.phase==='shelter' && operator,'Работы доступны после входа.');
      work(game,person,args);
    } else if(args.type==='travel') {
      need(game.phase==='shelter' && actor && !person.busy,'Для экспедиции тебе нужна свободная смена.');
      expedition(game,person,target);
    } else if(args.type==='shift') {
      need(game.phase==='shelter' && operator,'Смены доступны после входа.');
      if (coverCrew(game).length>1) {
        game.shiftReady ||= [];
        need(!game.shiftReady.includes(id),'Ты уже подтвердил завершение смены.');
        game.shiftReady.push(id);
        if (!coverCrew(game).every(p=>game.shiftReady.includes(p.id))) {
          event(game,'Смена почти завершена',`${person.name} подтвердил(а) готовность перейти к следующей смене.`);
          return;
        }
        game.shiftReady=[];
      }
      nextShift(game);
    } else throw new Error('Команда не распознана.');
  }
  function tick(game) {
    if(game.deadline&&['intro','vote'].includes(game.phase)&&Date.now()>=game.deadline) {
      expireGate(game);
      return true;
    }
    if(game.phase==='vote' && Date.now()>=game.endAt) {
      settle(game,true);
      return true;
    }
    return false;
  }
  function view(game,id) {
    const self=byId(game,id);
    need(self?.human,'Участник не найден.');
    const failed=game.phase==='end' && (game.closedByTime || ((game.entered||[]).length>0 && game.entered.every(member=>byId(game,member)?.status==='dead')));
    const awards=[];
    if(self.doneTask) awards.push(['task','Секретное задание']);
    if(self.honestEntry) awards.push(['honest','Честный вход']);
    if(failed&&game.firstOut===id) awards.push(['first','Позорные кикнули величайшего']);
    const people=game.people.map(p=>{
      const profile=profileText(game,p);
      return {id:p.id,name:p.name,human:p.human,status:p.status,busy:p.busy,
        fatigue:game.phase==='shelter'?p.fatigue:null,
        cards:p.revealed.filter(key=>profile[key]).map(key=>({key,label:labels[key],text:profile[key]})),
        ...(game.phase==='shelter' && p.status==='active'?{workRole:roles.find(role=>role.id===p.role).name}:{}),
        ...(p.id===id?{private:Object.entries(profile).filter(([,value])=>value).map(([key,value])=>({
          key,label:labels[key],text:value,revealed:p.revealed.includes(key),
          canReveal:p.status==='active'&&game.phase!=='end'&&!p.revealed.includes(key) &&
            (ordinary.includes(key) || key==='worldview'&&facingExit(game,p) || key==='task'&&isFinal(game))
        })),plans:p.wonder?[
          'Сверь журналы двух приборов и выдели измерение, на которое можно опираться.',
          'Начни лабораторную смену после краткого инструктажа и возьми свободного напарника.',
          'Раздели проект на параллельные работы по питанию, воздуху и наблюдению за угрозой.',
          `Подтверди проект «${game.scenario.research}» повторным наблюдением.`,
          'Передай проверенный результат оператору связи и проверь, что ответ относится к вашему району.'
        ]:p.plans,messages:p.messages,forSelf:{skills:skillSet(p.skills),luck:p.luck,tookItem:p.tookItem,bluffed:p.bluffed,taskDone:p.doneTask,tier:p.tier,action:p.action[0],actionUsed:p.actionUsed,assistUsed:p.assistUsed,queryUsed:p.queryUsed,offer:p.offerPass,admitted:game.admission.includes(id)}}:{})};
    });
    const ship=game.scenario;
    return {
      id:game.id, mode:game.mode, host:game.host, phase:game.phase, phaseName:phases[game.phase], self:id,
      people, scenario:{...ship,source:sources[ship.source]}, capacity:game.capacity, round:game.round, danger:game.danger,
      clock:game.clock, limit:game.limit, aggression:game.aggression, endAt:game.endAt,
      deadline:game.deadline||0, gateUsedAt:game.gateUsedAt, closedByTime:game.closedByTime, scene:game.scene, minutes:game.minutes, awards,
      shifts:game.shifts, stores:game.stores, resources, logs:game.log, reserve:canExpand(game),
      expansion:game.expansion.length, expanded:game.expansion.includes(id),
      blocked:game.blocked, voted:Object.keys(game.votes), myVote:game.votes[id], finalBallot:isFinal(game),
      readyToClose:coverCrew(game).every(p=>game.votes[p.id]),
      shiftReady:(game.shiftReady||[]).includes(id), admitCount:game.admission.length,
      modules:game.modules.map(room=>({...room,status:moduleStatus(game,room)})),
      searched:game.searched, evidence:game.evidence, outcome:game.outcome, debrief:game.debrief,
      endReason:game.endReason, reward:game.phase==='end'?(self.doneTask?1:0)+(['active','survived'].includes(self.status)?2:1):0
    };
  }
  return {newGame,move,tick,view,levelFor,profileText,skillSet,steps,durations,nickname,nicknameKey};
})();
