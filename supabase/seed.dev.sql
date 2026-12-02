-- Run on a disposable local project only.
update services set price_minor=10000*sort_order,duration_min=20+10*sort_order,active=true;
update studio set
 weekly='{"1":[["10:00","13:00"],["14:00","19:00"]],"2":[["10:00","19:00"]],"3":[["10:00","19:00"]],"4":[["10:00","19:00"]],"5":[["10:00","19:00"]],"6":[["10:00","19:00"]],"7":[["10:00","19:00"]]}',
 public_data='{"policy_version":"dev-1","privacy":"Тестовая среда. Разрешены только синтетические данные.","consent":"Согласие для локальной проверки с синтетическими данными."}';

