import type { ReactNode } from 'react';

/** Shared responsive layout for Food & Beverage / Beer item rows. */
export default function FoodBeerItemRow({
  item,
  quantity,
  amount,
  remove,
}: {
  item: ReactNode;
  quantity: ReactNode;
  amount: ReactNode;
  remove: ReactNode;
}) {
  return (
    <div className="food-beer-item-row">
      <div className="food-beer-item-slot food-beer-item-slot--item">{item}</div>
      <div className="food-beer-item-slot food-beer-item-slot--qty">{quantity}</div>
      <div className="food-beer-item-slot food-beer-item-slot--amount">{amount}</div>
      <div className="food-beer-item-slot food-beer-item-slot--remove">{remove}</div>
    </div>
  );
}
