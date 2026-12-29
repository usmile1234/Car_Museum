export function OwnerFields({ value, onChange }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  const max = new Date().getFullYear() + 2;
  return (
    <div className="fields">
      <div className="row">
        <label>
          购车年份
          <input type="number" min="1885" max={max} value={value.purchaseYear ?? ''} onChange={set('purchaseYear')} placeholder="选填" />
        </label>
        <label>
          颜色
          <input maxLength={30} value={value.color} onChange={set('color')} placeholder="选填，如 珍珠白" />
        </label>
      </div>
      <label>
        备注
        <textarea rows={4} maxLength={2000} value={value.notes} onChange={set('notes')} placeholder="选填，写下这辆车的故事" />
      </label>
    </div>
  );
}
