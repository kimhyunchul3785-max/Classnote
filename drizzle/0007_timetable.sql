INSERT INTO class_entries(kind,id,payload)
SELECT 'lessons', v.id, json_object('id',v.id,'title',v.class_name,'targetType','class','targetId',v.class_name,'date',v.first_day,'start',v.start_at,'end',v.end_at,'place',v.place,'weekly',json('true'),'until','','overrides',json('{}'),'signup',json('true'))
FROM (
  SELECT 'class-daechi-2-tue' AS id,'대치/2학년' AS class_name,'대치' AS place,'2027-01-05' AS first_day,'09:00' AS start_at,'12:00' AS end_at
  UNION ALL SELECT 'class-daechi-2-thu','대치/2학년','대치','2027-01-07','09:00','12:00'
  UNION ALL SELECT 'class-choisangwi-3-thu','최상위기숙/3학년','최상위기숙','2027-01-07','18:30','22:00'
  UNION ALL SELECT 'class-jaehaksaeng-1-fri','재학생전문관/1학년','재학생전문관','2027-01-08','08:30','12:00'
) v
WHERE NOT EXISTS (
  SELECT 1 FROM class_entries e WHERE e.kind='lessons' AND (e.id=v.id OR (
    json_extract(e.payload,'$.weekly')=1
    AND strftime('%w',json_extract(e.payload,'$.date'))=strftime('%w',v.first_day)
    AND COALESCE(NULLIF(json_extract(e.payload,'$.until'),''),'9999-12-31')>=v.first_day
    AND json_extract(e.payload,'$.start')<v.end_at AND json_extract(e.payload,'$.end')>v.start_at))
);
--> statement-breakpoint
INSERT INTO class_clock(id,rev) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET rev=rev+1;
