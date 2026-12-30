/* Simple line illustrations of postures and practices, drawn as SVG so they work offline and follow the
   light/dark theme. Keys are practice ids from content/practices.js. Figures use currentColor (the ink color);
   accents use the turmeric color. viewBox is 200 x 140; the floor line sits at y=128. */
window.PRANA = window.PRANA || {};

(() => {
  const S = 'fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"';
  const A = 'fill="none" stroke="var(--tur)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"';
  const head = (x, y) => `<circle cx="${x}" cy="${y}" r="11" fill="currentColor"/>`;
  const floor = '<path d="M14 130H186" stroke="var(--line)" stroke-width="3" stroke-linecap="round"/>';
  const svg = (body, label) => `<svg viewBox="0 0 200 140" role="img" aria-label="${label}">${floor}${body}</svg>`;

  // Seated cross-legged, front view. extra = arms (paths), plus optional additions.
  const seated = (arms, extra = '', hx = 100) =>
    `<path ${S} d="M100 52V96"/><path ${S} d="M100 98C80 98 58 104 56 114C68 122 86 116 100 112C114 116 132 122 144 114C142 104 120 98 100 98Z"/>` +
    `${arms}${head(hx, 34)}${extra}`;
  const armsKnees = `<path ${S} d="M70 106L78 80Q82 58 100 56Q118 58 122 80L130 106"/>`;

  const F = {};

  F.sit = svg(seated(armsKnees), 'Sitting cross-legged with a tall spine, hands resting on the knees');
  F.slowbreath = svg(seated(armsKnees, `<path ${A} d="M118 30c8 0 8 8 16 8s8-8 16-8"/><path ${A} d="M118 40c8 0 8 8 16 8s8-8 16-8"/>`), 'Sitting tall, breathing slowly through the nose');
  F.onemin = F.slowbreath;
  F.kapal = svg(seated(armsKnees, `<path ${A} d="M79 85h13m-5-4 5 4-5 4m34-4h-13m5-4-5 4 5 4"/>`), 'Sit tall with hands on knees. The arrows show the belly drawing in on the short exhale.');
  F.nadi = svg(seated(`<path ${S} d="M70 106L78 80Q82 58 100 56Q114 58 124 66L108 40"/>`, `<circle cx="106" cy="38" r="4" fill="var(--tur)"/>`), 'Sitting tall, right hand raised to the nose to close one nostril at a time');
  F.bhramari = svg(seated(`<path ${S} d="M88 34L72 50Q84 58 100 56Q116 58 128 50L112 34"/>`, `<path ${A} d="M126 20c6 4 6 12 0 16M134 14c10 7 10 21 0 28"/>`), 'Sitting with fingers resting on the ears, humming softly');
  F.opposite = F.sit;
  F.reflect = F.sit;

  // Thunderbolt: kneeling, sitting back on the heels, side view facing right.
  F.vajrasana = svg(`<path ${S} d="M66 124H128"/><path ${S} d="M62 112L128 120"/><path ${S} d="M62 110L66 62"/><path ${S} d="M68 70L86 96L104 112"/>${head(70, 46)}`, 'Kneeling and sitting back on the heels, spine tall, hands on the thighs');

  // Gentle seated twist: left hand crosses to the right knee, right hand supports behind.
  F.twist = svg(seated(`<path ${S} d="M88 58Q79 62 75 80L51 127H43"/><path ${S} d="M113 58Q122 63 119 79Q114 91 72 104"/>`, `<path ${A} d="M115 26Q98 9 77 23m0 0 7-1m-7 1 3-6"/>`, 94), 'Sitting tall and turning gently to the right: left hand on the right knee, right hand on the floor behind');

  // Cat and cow: show both shapes if the polished illustrations fail.
  const table = (back, neck, hx, hy) => `<path ${S} d="M60 124V82"/><path ${S} d="M60 124H30"/><path ${S} d="M140 124V82"/><path ${S} d="${back}"/><path ${S} d="${neck}"/>${head(hx, hy)}`;
  F.catcow = `<div class="pose-pair"><div>${svg(table('M60 80Q100 104 140 80', 'M140 80L152 68', 160, 58), 'Cow pose: belly drops, chest lifts')}<span>Cow: breathe in</span></div>` +
    `<div>${svg(table('M60 82Q100 40 140 82', 'M140 82L148 96', 152, 106), 'Cat pose: back rounds up, chin tucks')}<span>Cat: breathe out</span></div></div>`;

  // Wind-relieving: lying on the back hugging one knee.
  F.windrelief = svg(`<path ${S} d="M46 118H110L180 120"/><path ${S} d="M108 116L96 76L128 86"/><path ${S} d="M58 116Q70 84 98 80"/>${head(32, 114)}`, 'Lying on the back, hugging one knee toward the chest');

  // Legs up the wall.
  F.legsup = svg(`<path d="M160 18V128" stroke="var(--line)" stroke-width="6" stroke-linecap="round"/><path ${S} d="M46 118H146"/><path ${S} d="M150 116V34"/><path ${S} d="M70 116L104 122"/>${head(32, 114)}`, 'Lying on the back with the legs resting straight up a wall');

  // Corpse pose / deep rest.
  F.rest = svg(`<path ${S} d="M46 116H182"/><path d="M60 124H100" stroke="currentColor" stroke-width="7" stroke-linecap="round" opacity=".55"/>${head(32, 114)}<path ${A} d="M70 96c6-8 14-8 20 0M100 92c6-8 14-8 20 0"/>`, 'Lying flat on the back, arms by the sides, completely relaxed');
  F.sleep = F.rest;

  // Belly pumping: standing, knees bent, hands on thighs, leaning forward.
  F.agnisar = svg(`<path ${S} d="M96 126L114 102L92 84"/><path ${S} d="M92 84Q96 62 110 46"/><path ${S} d="M108 52L108 76L110 96"/>${head(118, 32)}<path ${A} d="M118 66h16M118 76h16"/><path ${A} d="M124 62l-6 4 6 4M128 72l6 4-6 4"/>`, 'Standing with knees bent and hands on the thighs, breath held out, belly drawing in and out');

  // Candle gazing: seated side view facing a candle.
  F.trataka = svg(`<path ${S} d="M56 116L104 120"/><path ${S} d="M56 114L60 66"/><path ${S} d="M62 74L80 98L96 112"/>${head(64, 50)}<rect x="152" y="92" width="14" height="34" rx="3" fill="var(--tur)" opacity=".75"/><path d="M159 72c-7 9-6 17 0 19c6-2 7-10 0-19z" fill="var(--tur)"/><path d="M78 48L150 82" stroke="var(--tur)" stroke-width="2.5" stroke-dasharray="4 6" stroke-linecap="round"/>`, 'Sitting tall and gazing softly at a candle flame at eye level');

  // Walking.
  F.walk = svg(`<path ${S} d="M100 56L96 92"/><path ${S} d="M96 92L80 108L74 126"/><path ${S} d="M96 92L114 110L124 126"/><path ${S} d="M98 62L84 82M98 62L114 80"/>${head(102, 40)}<circle cx="164" cy="34" r="10" fill="var(--tur)" opacity=".8"/>`, 'Walking easily, outdoors if you can');
  F.earth = F.walk.replace('Walking easily, outdoors if you can', 'A person walking outside in daylight');

  // Nasal rinse: head tilted over a sink, pouring from a neti pot.
  F.neti = `<svg viewBox="0 0 200 140" role="img" aria-label="A neti pot: a small pot with a long spout for rinsing the nose with salt water">` +
    `<path d="M62 70h76c4 34-10 52-38 52s-42-18-38-52z" fill="var(--tur)" opacity=".85"/><path d="M138 82c16-2 26-12 34-26" fill="none" stroke="var(--tur)" stroke-width="9" stroke-linecap="round"/>` +
    `<path d="M62 80c-16 0-20 22-2 26" fill="none" stroke="var(--tur)" stroke-width="7" stroke-linecap="round"/><path d="M70 70c0-10 60-10 60 0" fill="none" stroke="currentColor" stroke-width="4"/>` +
    `<path d="M176 50c4 8 4 14 0 18M182 62c2 6 2 10 0 14" fill="none" stroke="#5aa7c9" stroke-width="4" stroke-linecap="round"/>${floor}</svg>`;
  PRANA.figures = F;

  /* Illustrations in img/poses (made with an image tool, 960x540 WebP). Ids not listed here use the line drawing. */
  const sit = {f: 'sit', cap: 'Sit comfortably with a tall spine, shoulders relaxed, hands resting on the knees.'};
  PRANA.photos = {
    sit, slowbreath: sit, onemin: sit, reflect: sit, opposite: sit,
    kapal: {f:'kapal',
      cap:'Sit tall with both hands on your knees. The belly draws in as you exhale through your nose, then releases as the inhale comes on its own.',
      alt:'Three-quarter side view of a person sitting upright with both hands on their knees. An inward arrow points toward the lower belly.',
      cue:{x:55, y:64, text:'Belly draws in'}},
    nadi: {f: 'nadi', cap: 'Right thumb closes the right nostril; the ring finger closes the left. Switch sides with each breath.'},
    bhramari: {f: 'bhramari', cap: 'Index fingers rest gently on the ear flaps. Hum softly as you breathe out.'},
    vajrasana: {f: 'vajrasana', cap: 'Kneel and sit back on your heels, spine tall, hands on your thighs.'},
    twist: {f: 'twist', cap: 'Sit tall and turn gently to one side, one hand on the opposite knee and the other on the floor behind you. Then switch sides.'},
    catcow: {cap: 'Move slowly between the two: cow as you breathe in, cat as you breathe out.', frames: [['cow', 'Cow: breathe in', 'Cow pose: belly drops, chest lifts'], ['cat', 'Cat: breathe out', 'Cat pose: back rounds up, chin tucks']]},
    windrelief: {f: 'windrelief', cap: 'Lie on your back and hug one knee into your chest. Then switch legs.'},
    legsup: {f: 'legsup', cap: 'Lie on your back with your hips near the wall and rest both legs up it.'},
    rest: {f: 'rest', cap: 'Lie flat, arms a little away from your body, palms up. Let everything go.'}, sleep: null,
    agnisar: {f: 'agnisar', cap: 'Knees bent, hands on thighs. Breathe all the way out, hold, and pump the belly in and out.'},
    trataka: {f: 'trataka', cap: 'Sit tall with a candle at eye level, about an arm\'s length away, and gaze softly at the flame.'},
    earth: {f: 'earth', cap: 'Take a moment in the daylight outdoors or by a bright window.'},
    walk: {f: 'walk', cap: 'An easy walk after eating, outside if you can.'},
    neti: {f: 'neti', cap: 'Tilt your head over the sink and pour into the upper nostril, so the water flows out of the lower one.'}
  };
  /* Short silent guides in video/, with matching stills in img/pose-guides/. */
  PRANA.videos = {
    catcow: {f:'catcow', alt:'Guide on hands and knees on a mat.',
      cap:'Watch the spine move between cow on the inhale and cat on the exhale.'},
    agnisar: {f:'agnisar', badge:'Setup guide', label:'Play setup guide',
      alt:'Guide standing with bent knees and hands on her thighs.',
      cap:'This clip shows the starting position with bent knees and hands on the thighs. Use the written steps for the full round and recovery.'},
    walk: {f:'walk', badge:'Movement guide', alt:'Guide walking at an easy pace along a path.',
      cap:'Watch the relaxed arm swing and easy steps of a post-meal walk.'},
    windrelief: {f:'windrelief', alt:'Guide on her back on a mat with one knee bent.',
      cap:'Watch how to bring one knee toward the chest. Repeat on the other side.'},
    vajrasana: {f:'vajrasana', alt:'Guide kneeling on a mat.',
      cap:'Watch how to sit back onto the heels with a tall spine and hands resting on the thighs.'}
  };

  const legsUp = {file:'legsup', alt:'Guide lying on her back with both legs resting against the wall.'};
  const handPlacement = {file:'nadi', alt:'Guide seated upright with her right hand at her nose and her left hand resting on her knee.'};
  PRANA.poseGuides = {
    twist: {intro:'Tap through each position at your own pace.', steps:[
      {file:'sit', alt:'Guide sitting upright, shoulders facing forward.', title:'Start tall',
        cue:'Sit comfortably and let your spine lengthen as you breathe in.'},
      {file:'twist', alt:'Guide turning right with her left hand on her right knee.', title:'Turn gently to the right',
        cue:'Breathe out, turn to the right, and rest your left hand on your right knee. Take five slow breaths.'},
      {file:'twist', mirrored:true, alt:'Guide turning left with her right hand on her left knee.', title:'Come back through center',
        cue:'Sit tall again before turning left. Rest your right hand on your left knee for five slow breaths.'}
    ]},
    legsup: {intro:'The illustration shows the resting position. Tap through how to get in and out.', steps:[
      {...legsUp, title:'Start beside the wall', cue:'Sit sideways with one hip near the wall. Lie back as you swing both legs up.'},
      {...legsUp, title:'Settle and rest', cue:'Let the wall support your legs. Rest your arms by your sides and breathe slowly.'},
      {...legsUp, title:'Roll to one side', cue:'Lower your legs as you roll onto your side to come out of the pose.'}
    ]},
    nadi: {intro:'The illustration shows the starting hand position. Use the cues to switch sides.', steps:[
      {...handPlacement, title:'Place the right hand', cue:'Bring your right thumb to your right nostril and your right ring finger to your left nostril.'},
      {...handPlacement, title:'In through the left', cue:'Close your right nostril with your thumb and breathe in through the left.'},
      {...handPlacement, title:'Out and in on the right', cue:'Close the left with your ring finger and lift your thumb. Exhale through the right, then inhale on that same side.'},
      {...handPlacement, title:'Out through the left', cue:'Close the right with your thumb and lift your ring finger. Breathe out through the left to finish the round.'}
    ]}
  };
  PRANA.photos.sleep = PRANA.photos.rest;
})();
