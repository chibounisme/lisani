type Props = {
  items: readonly (readonly [string, string])[];
};

export function Statistics({ items }: Props) {
  return (
    <dl className="statistics">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            <bdi>{value}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}
