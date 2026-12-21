-- Run as administrator. No text, identifiers or individual responses.
select date_trunc('week',feedback_at at time zone 'Europe/Istanbul') as week,
       feedback_reason,count(*) as reports
from (select feedback_at,feedback_reason from public.hai_turns where feedback=-1
 union all select feedback_at,feedback_reason from public.hai_personal_turns where feedback=-1) as f
where feedback_at is not null group by 1,2 order by 1 desc,3 desc;
