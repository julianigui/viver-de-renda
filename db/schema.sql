-- Monitor de investimentos "Viver de renda": tabelas com prefixo inv_, leitura só para e-mails autorizados.
-- (Aplicado no Supabase em 11/12/2026. Os e-mails autorizados e o orçamento ficam só no banco.)

create table public.inv_acesso (email text primary key, nome text, criado_em timestamptz not null default now());

create or replace function public.inv_autorizado() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.inv_acesso a where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke all on function public.inv_autorizado() from public, anon;
grant execute on function public.inv_autorizado() to authenticated;

create table public.inv_ativos (
  id text primary key, titular text not null check (titular in ('Gui','Roberta','Beatriz')), instituicao text, nome text, classe text,
  moeda text not null check (moeda in ('BRL','USD')), finalidade text, no_casal boolean not null default true,
  aliquota_ir numeric not null default 0, status text, obs text);

create table public.inv_lancamentos (
  mes date not null check (mes = date_trunc('month', mes)::date), ativo_id text not null references public.inv_ativos(id),
  saldo_inicial numeric not null default 0, aportes numeric not null default 0, resgates numeric not null default 0,
  proventos numeric not null default 0, juros_cap numeric not null default 0, saldo_final numeric not null,
  rent_banco numeric, estimativa boolean not null default false, obs text, primary key (mes, ativo_id));

create table public.inv_posicoes (
  mes date not null check (mes = date_trunc('month', mes)::date), ativo_id text not null references public.inv_ativos(id),
  ativo text not null, isin text, classe text, moeda text, quantidade numeric, custo numeric, preco numeric,
  valor numeric not null, ganho numeric, rent_mes numeric, primary key (mes, ativo_id, ativo));

create table public.inv_indices (mes date primary key check (mes = date_trunc('month', mes)::date), ipca numeric, cpi numeric, ptax numeric, obs text);

create table public.inv_fluxo (
  id bigserial primary key, mes date not null check (mes = date_trunc('month', mes)::date), data date not null, conta text not null,
  titular text generated always as (case when conta ~* 'roberta' then 'Roberta' when conta ~* '(beatriz|m[ãa]e)' then 'Beatriz' else 'Gui' end) stored,
  descricao text not null, valor numeric not null, forma text,
  tipo text not null check (tipo in ('Despesa','Receita','Fatura cartão','Resgate investimento','Aporte investimento','Aplicação','Transferência')),
  categoria text, item text, origem text not null default 'open_finance', ext_id text unique, criado_em timestamptz not null default now());
create index on public.inv_fluxo (mes);

create table public.inv_cartao (
  id bigserial primary key, fatura date not null check (fatura = date_trunc('month', fatura)::date), data date, cartao text not null,
  titular text generated always as (case when cartao ~* 'roberta' then 'Roberta' when cartao ~* '(beatriz|m[ãa]e)' then 'Beatriz' else 'Gui' end) stored,
  descricao text not null, valor numeric not null, parcela text, cat_banco text, categoria text, ext_id text unique, criado_em timestamptz not null default now());
create index on public.inv_cartao (fatura);

create table public.inv_dividendos (
  id bigserial primary key, data date not null, titular text not null check (titular in ('Gui','Roberta','Beatriz')),
  ativo_id text references public.inv_ativos(id), ativo text, tipo text, moeda text not null check (moeda in ('BRL','USD')),
  valor numeric not null, ptax numeric,
  valor_brl numeric generated always as (valor * coalesce(case when moeda = 'BRL' then 1 else ptax end, 0)) stored,
  fonte text, criado_em timestamptz not null default now());
create index on public.inv_dividendos (data);

create table public.inv_regras (
  id serial primary key, ordem int not null, sentido text not null check (sentido in ('entrada','saida')),
  padrao text not null, tipo text not null, categoria text not null, item text not null default '', obs text);

create table public.inv_config (chave text primary key, valor jsonb not null);

do $$
declare t text;
begin
  foreach t in array array['inv_acesso','inv_ativos','inv_lancamentos','inv_posicoes','inv_indices','inv_fluxo','inv_cartao','inv_dividendos','inv_regras','inv_config'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.inv_autorizado())', t || '_leitura', t);
  end loop;
end $$;

create view public.inv_v_lancamentos with (security_invoker = true) as
select l.*, a.titular, a.instituicao, a.nome, a.classe, a.moeda, a.finalidade, a.no_casal, a.aliquota_ir,
  l.saldo_final - l.saldo_inicial - l.aportes + l.resgates + l.proventos as ganho_bruto,
  l.proventos + l.juros_cap as renda_caixa,
  (l.saldo_final - l.saldo_inicial - l.aportes + l.resgates + l.proventos) * a.aliquota_ir as ir,
  (l.saldo_final - l.saldo_inicial - l.aportes + l.resgates + l.proventos) * (1 - a.aliquota_ir) as ganho_liq,
  l.saldo_inicial + (l.aportes - l.resgates) / 2 as base
from public.inv_lancamentos l join public.inv_ativos a on a.id = l.ativo_id;

create view public.inv_v_resumo with (security_invoker = true) as
with s as (
  select titular, moeda, mes, sum(aportes) ap, sum(resgates) rs, sum(saldo_final) sf, sum(ganho_liq) gl, sum(base) bs
  from public.inv_v_lancamentos group by titular, moeda, mes
), r as (
  select s.*, i.ptax, case when s.sf <> 0 and s.bs > 0 then s.gl / s.bs end as rent,
    case when s.moeda = 'BRL' then i.ipca else i.cpi end as infl
  from s left join public.inv_indices i on i.mes = s.mes
)
select titular, moeda, mes,
  case when rent is not null and infl is not null then bs * ((1 + rent) / (1 + infl) - 1) * case when moeda = 'USD' then coalesce(ptax, 0) else 1 end end as renda_real_brl,
  (ap - rs) * case when moeda = 'USD' then coalesce(ptax, 0) else 1 end as aportes_ret_brl,
  sf * case when moeda = 'USD' then coalesce(ptax, 0) else 1 end as patrimonio_brl,
  gl * case when moeda = 'USD' then coalesce(ptax, 0) else 1 end as ganho_brl,
  rent, infl, ptax
from r;
grant select on public.inv_v_lancamentos, public.inv_v_resumo to authenticated;
revoke all on public.inv_v_lancamentos, public.inv_v_resumo from anon;
