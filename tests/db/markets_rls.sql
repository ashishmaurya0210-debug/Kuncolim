-- RLS check for public.markets. Run against a dev database (SQL editor or psql).
-- Raises an exception if the public (anon) role can do more than it should.

do $$
begin
  set local role anon;

  if not exists (select 1 from public.markets where slug = 'nit-goa') then
    raise exception 'FAIL: anon cannot read the active NIT Goa market';
  end if;

  begin
    perform settings from public.markets;
    raise exception 'FAIL: anon could read settings';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.markets (name, slug) values ('Test', 'test');
    raise exception 'FAIL: anon could insert a market';
  exception when insufficient_privilege then null;
  end;
end $$;

select 'markets RLS: ok' as result;
