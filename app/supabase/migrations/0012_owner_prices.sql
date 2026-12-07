-- Owner's answers of 2026-12-07 (roadmap 6.4):
--   the slim-fit hoodie costs 550 (the regular stays 650);
--   quantity prices are agreed on WhatsApp, so the site gives no automatic quantity discount;
--   the deposit is the shipping fee one way (0013 adds the print price for custom artwork).

update products set price = 550 where slug = 'slim';

delete from qty_tiers where min_qty > 1;
update qty_tiers set pct = 0, label = '1+' where min_qty = 1;

update settings set deposit_trips = 1;
