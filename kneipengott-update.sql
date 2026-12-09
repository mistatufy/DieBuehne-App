begin;
alter table public.buehne_rpg_players add column if not exists scene text;
alter table public.buehne_rpg_players add column if not exists last_roll jsonb;
create or replace function public.buehne_rpg(p_command text default 'state',p_value text default '',p_nonce uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid();
 p public.buehne_rpg_players;
 e public.buehne_rpg_events;
 g public.buehne_rpg_gear;
 day_key date:=(now() at time zone 'Europe/Berlin')::date;
 regular text[]:=array['karaoke','work','dart','gossip','search','stage','deal','duel'];
 daily_target text;
 action_kind text;
 energy_cost integer;
 ticks integer;
 capacity integer;
 success boolean;
 narrative text;
 earned integer;
 cash_before integer;
 respect_before integer;
 extra text:='';
 scenes constant jsonb:='{"bar":{"title":"Eine Rechnung mit Puls","story":"Dein Bierdeckel hustet und verlangt einen Betriebsrat. Der Wirt schiebt dir schweigend eine Schürze zu. Vom Stammtisch kommt verdächtiges Rascheln.","choices":[{"id":"work","label":"Die Schürze nehmen","energy":4,"target":9,"win":"kueche","lose":"keller"},{"id":"gossip","label":"Unter den Stammtisch horchen","energy":4,"target":12,"win":"amt","lose":"dart"}]},"kueche":{"title":"Die Knödelgewerkschaft","story":"In der Küche streiken die Knödel. Einer bietet dir einen Nebenjob als Streikbrecher an. Ein anderer trägt schon deinen Namensschild.","choices":[{"id":"deal","label":"Mit dem Knödel verhandeln","energy":5,"target":13,"win":"markt","lose":"buehne"},{"id":"search","label":"Die Streikkasse suchen","energy":4,"target":11,"win":"keller","lose":"amt"}]},"keller":{"title":"Pfand aus der Zukunft","story":"Ein leerer Kasten enthält eine Flasche mit dem Etikett „Morgen“. Aus der Wand dringt Applaus, der noch gar nicht stattgefunden hat.","choices":[{"id":"search","label":"Die Flasche aus dem Kasten ziehen","energy":4,"target":10,"win":"markt","lose":"dart"},{"id":"secret","label":"Durch die falsche Wand steigen","energy":7,"target":17,"win":"loge","lose":"amt"}]},"amt":{"title":"Das Amt für unzuständige Ämter","story":"Ein Dackel stempelt deine Rechnung „vorläufig essbar“. Für einen Auftrag fehlen ihm ein Zeuge und vier Zentimeter Schwanz.","choices":[{"id":"quest","label":"Den Auftrag mit Pfotenabdruck annehmen","energy":3,"target":8,"win":"buehne","lose":"bar"},{"id":"gossip","label":"Die Akte des Dackels lesen","energy":5,"target":12,"win":"loge","lose":"kueche"}]},"dart":{"title":"Der Rollator im Halteverbot","story":"Vor der Dartscheibe steht ein goldener Rollator. Sein Besitzer fordert entweder ein Duell oder einen schriftlichen Beweis, dass du werfen kannst.","choices":[{"id":"dart","label":"Auf die Parksündertafel werfen","energy":4,"target":11,"win":"buehne","lose":"bar"},{"id":"duel","label":"Das Duell um den Parkplatz annehmen","energy":6,"target":15,"win":"loge","lose":"keller"}]},"buehne":{"title":"Zugabe auf Rezept","story":"Der Notarzt verteilt Ohrstöpsel. Das Publikum hält ihn für deinen Manager. Jemand hat gerade die Nebelmaschine auf „Gulasch“ gestellt.","choices":[{"id":"karaoke","label":"Ins blinkende Mikrofon singen","energy":5,"target":12,"win":"markt","lose":"amt"},{"id":"stage","label":"Aus dem Gulaschnebel treten","energy":5,"target":14,"win":"loge","lose":"kueche"}]},"markt":{"title":"Schwarzmarkt für Ausreden","story":"Am Hinterausgang verkauft eine Oma wasserdichte Ausreden. Ihr Kassenzettel ist so lang, dass er draußen einen Radweg blockiert.","choices":[{"id":"deal","label":"Eine Ausrede gegen Pfand tauschen","energy":4,"target":12,"win":"amt","lose":"bar"},{"id":"work","label":"Den Kassenzettel einrollen","energy":4,"target":9,"win":"dart","lose":"kueche"}]},"loge":{"title":"Die Loge der leeren Gläser","story":"Hinter dem Vorhang tagt der Ältestenrat der Untersetzer. Der Vorsitzende ist feucht und verlangt einen würdigen Gegner.","choices":[{"id":"duel","label":"Den Untersetzer herausfordern","energy":6,"target":16,"win":"markt","lose":"dart"},{"id":"secret","label":"Das Protokoll aus dem Tresor holen","energy":7,"target":17,"win":"buehne","lose":"keller"}]}}'::jsonb;
 scene_id text;
 choice jsonb;
 roll integer;
 bonus integer;
 target integer;
 duel_won boolean;
begin
 if me is null or not exists(select 1 from public.meetme_profiles where id=me) then
   raise exception 'MEETME_PROFILE_REQUIRED';
 end if;
 if p_command='start' then
   insert into public.buehne_rpg_players(id) values(me) on conflict(id) do nothing;
 end if;
 select * into p from public.buehne_rpg_players where id=me for update;
 if not found then return jsonb_build_object('player',null); end if;

 capacity:=least(60,30+(p.xp/100)*2);
 ticks:=greatest(0,floor(extract(epoch from (now()-p.energy_at))/180)::integer);
 if p.energy>=capacity or p.energy+ticks>=capacity then
   p.energy:=capacity;
   p.energy_at:=now();
 elsif ticks>0 then
   p.energy:=p.energy+ticks;
   p.energy_at:=p.energy_at+ticks*interval '3 minutes';
 end if;
 daily_target:=regular[1+((day_key-date '2026-01-01')%8+8)%8];
 if p.daily_day is distinct from day_key then p.daily_day:=day_key; p.daily_progress:=0; end if;
 scene_id:=case when scenes ? p.scene then p.scene else 'bar' end;
 if p_nonce is not null and p_nonce=p.last_command then p_command:='state'; end if;

 if p_command='buy' then
   select * into g from public.buehne_rpg_gear where id=p_value and price is not null;
   if not found then raise exception 'UNKNOWN_ITEM'; end if;
   if g.id=any(p.inventory) then raise exception 'ITEM_OWNED'; end if;
   if p.cash<g.price then raise exception 'NOT_ENOUGH_CASH'; end if;
   p.cash:=p.cash-g.price;
   p.inventory:=array_append(p.inventory,g.id);
   narrative:='Im Besitz: '||g.title||'.';
 elsif p_command='equip' then
   if p_value<>'' and not(p_value=any(p.inventory)) then raise exception 'ITEM_MISSING'; end if;
   p.equipped:=nullif(p_value,'');
 elsif p_command='act' then
   select option into choice
     from jsonb_array_elements(scenes->scene_id->'choices') as options(option)
     where option->>'id'=p_value;
   if not found then raise exception 'SCENE_CHANGED'; end if;
   if p_value='quest' and p.quest is not null then raise exception 'QUEST_ACTIVE'; end if;
   energy_cost:=(choice->>'energy')::integer;
   if p.energy<energy_cost then raise exception 'NOT_ENOUGH_ENERGY'; end if;
   p.energy:=p.energy-energy_cost;
   p.actions:=p.actions+1;
   select * into g from public.buehne_rpg_gear where id=p.equipped;
   action_kind:=p_value;
   roll:=1+floor(random()*20)::integer;
   bonus:=least(4,(p.luck+coalesce(g.luck,0))/8)
     +case
       when p_value in ('duel','dart') then least(3,coalesce(g.defense,0)/10)
       when p_value in ('karaoke','deal','gossip','stage') then least(3,(p.charisma+coalesce(g.charisma,0))/8)
       else 0
      end;
   target:=(choice->>'target')::integer;
   success:=roll=20 or (roll<>1 and roll+bonus>=target);
   select * into strict e from public.buehne_rpg_events
     where action=action_kind
       and (p_value='quest' or (p_value in ('duel','secret') and (cash>0)=success)
         or (p_value not in ('duel','secret','quest') and (case when success then cash>=0 else cash<=0 end)))
     order by (story=coalesce(p.last_event,'')),random() limit 1;
   duel_won:=p_value='duel' and success;
   if duel_won then p.wins:=p.wins+1; end if;
   scene_id:=choice->>(case when success then 'win' else 'lose' end);
   p.last_roll:=jsonb_build_object('die',roll,'bonus',bonus,'target',target,'success',success,'label',choice->>'label');
   cash_before:=p.cash;
   respect_before:=p.respect;
   earned:=case when success then greatest(2,e.xp*3/5) else greatest(1,e.xp/4) end;
   p.cash:=greatest(0,p.cash+case when success then greatest(0,e.cash)*2/5
     else least(-30,e.cash*4/5)+least(25,coalesce(g.defense,0)/2) end);
   p.respect:=greatest(0,p.respect+case when success then least(2,greatest(0,e.respect)) else -1 end);
   if success and roll>=16 then
     p.luck:=p.luck+e.luck;
     p.charisma:=p.charisma+e.charisma;
   end if;
   if action_kind='secret' and success then p.secrets:=p.secrets+1; end if;
   if p_value='quest' and success then
     p.quest:=jsonb_build_object('story',e.story,'target',regular[1+floor(random()*8)::integer],'progress',0,'goal',2+floor(random()*3)::integer);
   elsif success and p.quest->>'target'=p_value then
     p.quest:=jsonb_set(p.quest,'{progress}',to_jsonb((p.quest->>'progress')::integer+1));
     if (p.quest->>'progress')::integer >= (p.quest->>'goal')::integer then
       p.cash:=p.cash+280;
       earned:=earned+35;
       p.respect:=p.respect+4;
       p.quests:=p.quests+1;
       p.quest:=null;
       extra:=extra||' Auftrag erledigt!';
     end if;
   end if;
   if success and p_value=daily_target and p.daily_progress<3 then
     p.daily_progress:=p.daily_progress+1;
     if p.daily_progress=3 then
       p.cash:=p.cash+180;
       earned:=earned+25;
       extra:=extra||' Tagesaufgabe geschafft!';
     end if;
   end if;
   if success and e.loot and random()<.30 then
     select * into g from public.buehne_rpg_gear where not(id=any(p.inventory))
       and (price is not null or (action_kind='secret' and random()<.20))
       order by random() limit 1;
     if found then
       p.inventory:=array_append(p.inventory,g.id);
       extra:=extra||' Beute: '||g.title||'.';
     end if;
   end if;
   p.xp:=p.xp+earned;
   p.last_event:=e.story;
   narrative:=(case when p_value='quest' and not success then
     'Der Dackel frisst deinen Antrag. Du darfst ihn in dreifacher Ausfertigung neu schreiben.'
     else e.story end)||extra||' +'||earned||' XP · '||
      case when p.cash>=cash_before then '+' else '−' end||to_char(abs(p.cash-cash_before)/100.0,'FM999999990.00')
      ||' Credits · Ansehen '||case when p.respect>=respect_before then '+' else '' end||(p.respect-respect_before);
   p.last_roll:=p.last_roll||jsonb_build_object('story',narrative);
 elsif p_command not in ('state','start') then raise exception 'UNKNOWN_COMMAND';
 end if;
 if narrative is not null then
   p.journal:=jsonb_build_array(narrative)||jsonb_path_query_array(p.journal,'$[0 to 10]');
 end if;
 if p_nonce is not null and p_command in ('act','buy','equip') then p.last_command:=p_nonce; end if;
 update public.buehne_rpg_players set
 (cash,xp,energy,energy_at,luck,charisma,respect,actions,wins,secrets,quests,quest,
 daily_day,daily_progress,inventory,equipped,journal,last_event,last_command,scene,last_roll)=
 (p.cash,p.xp,p.energy,p.energy_at,p.luck,p.charisma,p.respect,p.actions,p.wins,p.secrets,p.quests,p.quest,
 p.daily_day,p.daily_progress,p.inventory,p.equipped,p.journal,p.last_event,p.last_command,scene_id,p.last_roll) where id=me;
 return jsonb_build_object(
   'player',to_jsonb(p)-'id'-'last_event'-'last_command',
   'message',narrative,'daily_target',daily_target,
   'scene',scenes->scene_id,
   'rules_version',2,
   'gear',(select jsonb_agg(to_jsonb(k) order by k.price nulls last,k.title) from public.buehne_rpg_gear k),
   'leaderboard',coalesce((select jsonb_agg(to_jsonb(top) order by top.position) from (
     select row_number() over(order by b.respect desc,b.xp desc,b.id) position,
     m.nickname,b.respect,b.xp,(b.id=me) own
     from public.buehne_rpg_players b join public.meetme_profiles m on m.id=b.id
     order by b.respect desc,b.xp desc,b.id limit 25) top),'[]'::jsonb));
end;
$$;

commit;
