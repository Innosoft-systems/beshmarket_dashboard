export interface Restaurant {
  _id: string;
  name: string;
  slug?: string;
  category_id?: string;
  owner_id?: string | { _id: string; phone: string; username?: string };
  phone: string;
  address: string;
  city: string;
  district: string;
  description?: string;
  lat?: number;
  lng?: number;
  cuisine_tags?: string[];
  eco_score?: number;
  avg_prep_time?: number;
  telegram_chat_id?: string;
  min_order_amount?: number;
  delivery_fee?: number;
  commission_rate?: number;
  logo?: string;
  cover_image?: string;
  is_active: boolean;
  is_open: boolean
  /** Closed by the presence sweep rather than by the owner. */
  auto_closed?: boolean
  /** Opened by an admin: the presence sweep leaves it open until someone closes it. */
  opened_by_admin?: boolean
  last_seen_at?: string | null;
  is_verified?: boolean;
  status?: string;
  avg_rating: number;
  type?: 'restaurant' | 'market';
  order?: number;
}

export interface GetRestaurantsParams {
  page?: number;
  limit?: number;
  search?: string;
  is_active?: boolean;
}
