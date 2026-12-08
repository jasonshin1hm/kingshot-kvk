/* =====================================================================
   아이템 마스터 (이벤트와 무관, 누적)
   - 새 아이템이 나오면 여기에 한 줄 추가 + icons/ 에 아이콘 파일 추가
   - id 는 이벤트 데이터(event-*.js)의 shop.item 에서 참조
   - qty 는 기본 단위수량(OCR 검증용 기본값). 실제 슬롯별 수량은 이벤트 데이터의 shop.qty 가 씀
     (망치는 HOT형 75 기준 — 일반형 30 은 이벤트마다 다름)
   ===================================================================== */
window.ITEMS = {
  pure_gold:              { name:"순금",         icon:"icons/pure_gold.png", qty:58 },
  hammer:                 { name:"망치",         icon:"icons/hammer.png", qty:75 },
  universal_piece:        { name:"공용조각",     icon:"icons/universal_piece.png", qty:12 },
  universal_shard:        { name:"공용섬조각",   icon:"icons/universal_shard.png", qty:1 },
  mithril:                { name:"미스릴",       icon:"icons/mithril.png", qty:1 },
  legend_gear_chest:      { name:"레전드장비상자", icon:"icons/legend_gear_chest.png", qty:1 },
  normal_gear_chest:      { name:"일반장비상자", icon:"icons/normal_gear_chest.png", qty:30 },
  design_sketch:          { name:"설계스케치",   icon:"icons/design_sketch.png", qty:28 },
  gold_thread:            { name:"금사",         icon:"icons/gold_thread.png", qty:140 },
  silk:                   { name:"비단",         icon:"icons/silk.png", qty:14000 },
  gem_blueprint:          { name:"보석도면",     icon:"icons/gem_blueprint.png", qty:24 },
  gem_manual:             { name:"보석매뉴얼",   icon:"icons/gem_manual.png", qty:24 },
  pet_food:               { name:"펫먹이",       icon:"icons/pet_food.png", qty:4800 },
  pet_breakthrough_chest: { name:"펫돌파상자",   icon:"icons/pet_breakthrough_chest.png", qty:7 },
  adv_training_record:    { name:"고급훈련기록", icon:"icons/adv_training_record.png", qty:10 }
};
