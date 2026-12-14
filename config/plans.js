// Monthly limits are intentionally separate: one AI generation round and one
// download/share action each consume one credit from their own allowance.
export const PLANS = {
  starter: { price: 10.00, generations: 20, downloads: 20, ads: 20 },
  grow: { price: 29.99, generations: 50, downloads: 50, ads: 50 },
  scale: { price: 100.00, generations: 200, downloads: 200, ads: 200 }
};
