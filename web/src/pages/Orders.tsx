import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PriceTable, Project } from '../types';
import { useAppStore } from '../store/useAppStore';
import {
  actions,
  basis,
  demoProject,
  freeze,
  phases,
  progress,
  validOrder,
  workTicket,
  type Order,
  type Action,
} from '../lib/orders';
import { listRows, readOne, storeRecord } from '../lib/businessDb';
import { formatMoney, centsToStr, toCents } from '../lib/money';
import { reviewProject } from '../lib/arrange';
import { fmtDateTime } from '../lib/constants';
import { downloadBlob } from '../lib/watermark';
import { computeQuote } from '../lib/quote';
import { composePlan } from '../lib/planDoc';
import { Icon } from '../components/Icons';
import { orderChanges } from '../lib/orderChanges';
const err = (e: unknown) => (e instanceof Error ? e.message : '未能读取本机订单');
const outstanding = (o: Order) => formatMoney(centsToStr(toCents(o.versions[0].total) - toCents(o.paid)));
const saveText = (content: string, name: string) =>
  downloadBlob(new Blob(['\ufeff', content], { type: 'text/plain;charset=utf-8' }), name + '.txt');

function ChangeList({ order, draft }: { order: Order; draft?: string }) {
  const [last, previous] = order.versions;
  const from = draft ? last : previous;
  if (!from) return null;
  const diff = orderChanges(from.basis, draft || last.basis);
  if (!diff) return <p>旧版记录暂时无法自动比对，请下载原件核对。</p>;
  const label = '第 ' + from.version + ' 版 → ' + (draft ? '当前草稿' : '第 ' + last.version + ' 版');
  const title = label + '　' + diff.amount;
  const download = () =>
    saveText(
      [
        '方案变更核对单  ' + order.number,
        order.project,
        title,
        diff.totals,
        '',
        ...diff.rows,
        ...diff.locations,
        '',
        '请对照对应版本的完整方案与报价复核。本单不代表已取得客户确认。',
      ].join('\r\n'),
      order.number + '_变更核对单_' + (draft ? '草稿' : 'V' + last.version)
    );
  return (
    <details className="order-diff" open={!!draft}>
      <summary>{title}</summary>
      <div className="biz-head">
        <strong>{diff.totals}</strong>
        <button type="button" className="btn btn-outline" onClick={download}>
          下载变更核对单
        </button>
      </div>
      <ul>
        {[...diff.rows, ...diff.locations].map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </details>
  );
}

export function Orders() {
  const projects = useAppStore((s) => s.projects);
  const [rows, setRows] = useState<Order[]>([]),
    [error, setError] = useState(''),
    [query, setQuery] = useState('');
  const [choice, setChoice] = useState('全部');
  useEffect(() => {
    listRows<Order>('orders')
      .then((data) => setRows(data.sort((a, b) => b.history[0].at.localeCompare(a.history[0].at))))
      .catch((e) => setError(err(e)));
  }, []);
  const filtered = rows.filter(
    (o) =>
      (choice === '全部' || o.status === choice) &&
      [o.client, o.project, o.number, o.owner].join(' ').includes(query.trim())
  );
  return (
    <div className="page orders">
      <div className="biz-head">
        <div>
          <h1>订单交付</h1>
          <p>按客户确认的版本执行，变更、验收与款项分别留档。</p>
        </div>
        <Link className="btn btn-primary" to="/">
          从项目发起
        </Link>
      </div>
      <div className="biz-row">
        <input
          aria-label="搜索订单"
          className="input"
          value={query}
          placeholder="搜索订单号、客户或经办人"
          onChange={(e) => setQuery(e.target.value)}
        />
        <select aria-label="交付状态" className="select" value={choice} onChange={(e) => setChoice(e.target.value)}>
          {['全部', ...phases].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {error && <p role="alert">{error}</p>}
      {!filtered.length && !error && (
        <div className="biz-card">
          <h3>{rows.length ? '没有匹配的订单' : '从第一份报价开始'}</h3>
          <p>在项目中打开「订单交付」，核对客户和金额，再生成待确认客户包。</p>
        </div>
      )}
      {filtered.map((o) => (
        <article className="biz-card biz-order" key={o.id}>
          <div>
            <small>
              {demoProject(o.id) ? '示例 · ' : ''}
              {o.number}　{o.date}
            </small>
            <h3>{o.project}</h3>
            <p>
              {o.client} · {o.owner}
            </p>
          </div>
          <div>
            <small>
              第 {o.versions.length} 版 · {o.status}
            </small>
            <h3>{formatMoney(o.versions[0].total)}</h3>
            <p>{o.status === '已取消' ? '已撤销' : '余额 ' + outstanding(o)}</p>
          </div>
          {projects.some((p) => p.id === o.id) ? (
            <Link className="btn btn-outline" to={'/projects/' + o.id + '?tab=order'}>
              查看订单 →
            </Link>
          ) : (
            <button className="btn btn-outline" onClick={() => saveText(JSON.stringify(o, null, 2), o.number)}>
              导出内部记录
            </button>
          )}
        </article>
      ))}
    </div>
  );
}

const prompts = [
  '登记客户姓名、确认日期和邮件或签单编号',
  '填写班组负责人、进场时间、场地和交接要求',
  '记录完成时间、搭建负责人及现场复核情况',
  '记录验收人、签收单号、撤场和设备归还结果',
  '填写结清凭据或发票编号',
];
export function OrderPanel({ p, pt }: { p: Project; pt: PriceTable }) {
  const [order, setOrder] = useState<Order>(),
    [busy, setBusy] = useState('正在读取…'),
    [error, setError] = useState('');
  const [operator, setOperator] = useState(''),
    [client, setClient] = useState(p.brief.clientName),
    [date, setDate] = useState(p.brief.date);
  const [detail, setDetail] = useState(''),
    [amount, setAmount] = useState(''),
    [mode, setMode] = useState<Action>('advance'),
    [checked, setChecked] = useState(false);
  const toast = useAppStore((s) => s.addToast);
  useEffect(() => {
    let live = true;
    readOne<Order>('orders', p.id)
      .then((o) => {
        if (live) {
          setOrder(o);
          setOperator(o?.owner || '');
          setBusy('');
        }
      })
      .catch((e) => {
        if (live) setError(err(e));
      });
    return () => {
      live = false;
    };
  }, [p.id]);
  const frozen = order?.versions[0],
    current = basis(p, pt);
  const changed = !!frozen && frozen.basis !== current;
  const status = order?.status || '待确认',
    index = phases.indexOf(status);
  const quote = computeQuote(p, pt),
    warnings = reviewProject(p, pt);
  const closed = index > 4,
    issuing = !order || (changed && mode === 'advance');
  const needsSync = client.trim() !== p.brief.clientName || date !== p.brief.date;
  const changeInfo = () => {
    if (!client.trim() || !date) {
      setError('请填写客户和活动日期');
      return;
    }
    useAppStore.getState().updateProject(p.id, (d) => {
      const before = composePlan(d.brief, d.points).sections.understanding;
      d.brief.clientName = client.trim();
      d.brief.date = date;
      if (d.plan && d.plan.sections.understanding === before)
        d.plan.sections.understanding = composePlan(d.brief, d.points).sections.understanding;
    });
    setError('');
    setChecked(false);
    toast('已更新客户和日期，请核对方案中的手写内容', 'success');
  };
  const act = async () => {
    setError('');
    try {
      if (!operator.trim()) throw Error('请填写经办人。');
      if (!checked) throw Error('请先核对信息并勾选确认。');
      setBusy('正在保存…');
      let next: Order, attachment: { id: string; blob: Blob } | undefined;
      if (issuing) {
        if (needsSync) throw Error('请先同步客户和日期到方案。');
        validOrder(p, pt);
        if (!client.trim() || !date) throw Error('请补全客户和日期。');
        if (order && !detail.trim()) throw Error('请填写修订原因。');
        const { prepareClientPack } = await import('../components/Studio');
        const out = await prepareClientPack({ ...p, version: (order?.versions.length || 0) + 1 }, pt, setBusy);
        const state = useAppStore.getState();
        if (state.projects.find((a) => a.id === p.id) !== p || state.priceTables.find((a) => a.id === pt.id) !== pt)
          throw Error('导出时方案或价目已变动，请重新核对。');
        next = freeze(p, pt, out.name, operator, client, detail, order);
        attachment = { id: next.versions[0].id, blob: out.blob };
      } else {
        if (!order) throw Error('请先创建订单。');
        next = progress(order, mode, operator, detail, amount, changed);
      }
      await storeRecord('orders', p.id, next, order?.revision || 0, attachment);
      setOrder(next);
      setChecked(false);
      setDetail('');
      setAmount('');
      setMode('advance');
      toast('已保存 · ' + next.status, 'success');
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy('');
    }
  };
  const getPack = async (v: Order['versions'][number]) => {
    try {
      const blob = await readOne<Blob>('packages', v.id);
      if (!blob) throw Error('未找到原件，请复核存储。');
      downloadBlob(blob, order?.number + '_第' + v.version + '版_' + v.file);
    } catch (e) {
      setError(err(e));
    }
  };
  const prompt =
    mode === 'cancel'
      ? '说明取消原因及交接情况'
      : mode === 'return'
        ? '不合格项、整改责任人和期限'
        : mode !== 'advance'
          ? '填写流水号或线下凭据编号'
          : order
            ? '说明本次改动及费用变化'
            : '可选，填写客户需求或交付约定';
  return (
    <div className="order-wrap">
      <div className="biz-card order-summary">
        <div className="biz-head">
          <div>
            <small>
              {demoProject(p.id) ? '示例项目 · ' : ''}
              {order?.number || '尚未生成订单'}
            </small>
            <h2>{order ? status : '核对提案与报价'}</h2>
          </div>
          <Link to="/orders">全部订单 →</Link>
        </div>
        <div className="order-steps">
          {['提案', '客户确认', '派工', '搭建', '验收撤场', '结清'].map((s, i) => (
            <span
              key={s}
              className={
                closed && index === 6
                  ? ''
                  : i <= (order ? index : -1)
                    ? 'done'
                    : i === (order ? index + 1 : 0)
                      ? 'current'
                      : ''
              }
            >
              {s}
            </span>
          ))}
        </div>
        <div className="biz-head">
          <div>
            <small>{order ? '订单金额' : '含税报价'}</small>
            <h2>{formatMoney(frozen?.total || quote.summary.total)}</h2>
          </div>
          {order && (
            <>
              <div>
                <small>已收净额</small>
                <h3>{formatMoney(order.paid)}</h3>
              </div>
              <div>
                <small>未收</small>
                <h3>{index === 6 ? '—' : outstanding(order)}</h3>
              </div>
            </>
          )}
          <div>
            <small>当前方案</small>
            <h3>{p.points.length} 个点位</h3>
          </div>
        </div>
        {changed && (
          <p className="biz-alert">
            当前方案已变更，最新报价 {formatMoney(quote.summary.total)}。
            {closed ? '已结束的订单保留原版本。' : '修订后需重新确认，原客户包保留。'}
          </p>
        )}
        {order && <ChangeList key={order.versions.length} order={order} draft={changed ? current : undefined} />}
      </div>
      <section className="biz-card">
        {closed && (
          <p>
            {index === 5
              ? '已结清。保留客户确认的原件与执行记录，后续新需求请另建项目。'
              : '该订单已取消，历史版本仅供存档。'}
          </p>
        )}
        {!closed && (
          <fieldset disabled={!!busy} className="biz-form">
            <h3>{issuing ? (order ? '修订提案' : '建立交付记录') : actions[index]}</h3>
            {order && (
              <select
                className="select"
                aria-label="订单操作"
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value as Action);
                  setChecked(false);
                  setDetail('');
                  setError('');
                }}
              >
                <option value="advance">{changed ? '修订提案' : actions[index]}</option>
                {index > 0 && !changed && <option value="payment">登记收款</option>}
                {toCents(order.paid) > 0n && <option value="refund">登记退款</option>}
                {index === 3 && <option value="return">验收退回</option>}
                <option value="cancel">取消订单</option>
              </select>
            )}
            {issuing && (
              <>
                <div className="biz-row">
                  <label>
                    客户名称
                    <input
                      className="input"
                      value={client}
                      maxLength={60}
                      onChange={(e) => setClient(e.target.value)}
                    />
                  </label>
                  <label>
                    活动日期
                    <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
                  </label>
                </div>
                {needsSync && (
                  <button className="btn btn-outline" onClick={changeInfo}>
                    同步到方案
                  </button>
                )}
                {warnings.map((w) => (
                  <p className="biz-alert" key={w}>
                    {w}
                  </p>
                ))}
                <p>
                  客户包包含含价清单、方案书、点位图、效果图及离线 3D。
                  {p.venue.photoFit?.share ? '含已授权的现场照片。' : ''}
                  {p.points.some((q) => q.modelId) ? '含完整自有模型。' : ''}
                </p>
              </>
            )}
            <label>
              经办人
              <input className="input" maxLength={40} value={operator} onChange={(e) => setOperator(e.target.value)} />
            </label>
            {['payment', 'refund'].includes(mode) && (
              <label>
                金额（元）
                <input
                  className="input"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
            )}
            <label>
              凭据与说明
              <textarea
                className="textarea"
                rows={3}
                value={detail}
                maxLength={500}
                placeholder={issuing || mode !== 'advance' ? prompt : prompts[index]}
                onChange={(e) => setDetail(e.target.value)}
              />
            </label>
            <label>
              <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />{' '}
              {issuing ? '已核对场地、报价与对外展示授权' : '已核对线下凭据与当前版本'}
            </label>
            <button className="btn btn-primary" onClick={act}>
              {busy ||
                (issuing
                  ? order
                    ? '生成修订版'
                    : '生成待确认客户包'
                  : mode === 'advance'
                    ? actions[index]
                    : { cancel: '确认取消订单', payment: '保存收款', refund: '保存退款', return: '退回整改' }[mode])}
            </button>
            <small>本机登记，客户确认、派工和收退款均由经办人在线下完成。系统不会自动发送或扣款。</small>
          </fieldset>
        )}
        {error && (
          <p role="alert" className="t-danger">
            {error}
          </p>
        )}
        {order && (
          <div className="biz-files">
            <h3>交付原件</h3>
            {order.versions.map((v) => (
              <button className="btn btn-outline" key={v.id} onClick={() => getPack(v)}>
                <Icon name="export" size={15} />第 {v.version} 版 · {formatMoney(v.total)} · {v.points} 个点位
              </button>
            ))}
            {index >= 2 && index <= 5 && (
              <button className="btn btn-outline" onClick={() => saveText(workTicket(order), order.number + '_执行单')}>
                下载执行单（不含报价）
              </button>
            )}
            <button
              className="btn btn-ghost"
              onClick={() => saveText(JSON.stringify(order, null, 2), order.number + '_内部记录')}
            >
              导出内部记录（含需求与费用）
            </button>
          </div>
        )}
      </section>
      <section className="biz-card">
        <h3>跟进记录</h3>
        {order ? (
          order.history.map((entry, i) => (
            <div className="biz-log" key={i}>
              <small>
                {fmtDateTime(entry.at)} · 第 {entry.version} 版 · {entry.operator}
              </small>
              <h4>{entry.name}</h4>
              <p>{entry.detail}</p>
            </div>
          ))
        ) : (
          <p>生成提案后可反复下载原件。客户改稿会触发重新确认，后续在此记录现场执行和结算。</p>
        )}
      </section>
    </div>
  );
}
