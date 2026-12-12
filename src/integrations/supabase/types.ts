export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          featured_categories: NonNullable<Json>
          footer_links: NonNullable<Json>
          id: boolean
          recompute_bearer: string | null
          site_tagline: string
          trending_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          featured_categories?: NonNullable<Json>
          footer_links?: NonNullable<Json>
          id?: boolean
          recompute_bearer?: string | null
          site_tagline?: string
          trending_count?: number
          updated_at?: string
        }
        Update: {
          featured_categories?: NonNullable<Json>
          footer_links?: NonNullable<Json>
          id?: boolean
          recompute_bearer?: string | null
          site_tagline?: string
          trending_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      attribute_axes: {
        Row: {
          created_at: string
          default_values: string[]
          id: string
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_values?: string[]
          id?: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_values?: string[]
          id?: string
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      brands: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          id: string
          name: string
          parent_id: string | null
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          parent_id?: string | null
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      cities: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      click_events: {
        Row: {
          created_at: string
          id: string
          product_id: string
          referrer: string | null
          user_id: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          referrer?: string | null
          user_id?: string | null
          vendor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          referrer?: string | null
          user_id?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "click_events_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "click_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_scores: {
        Row: {
          avg_30d: number
          best_vendor_id: string | null
          current_best_price: number
          discount_pct: number
          label: Database["public"]["Enums"]["deal_label"]
          product_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avg_30d: number
          best_vendor_id?: string | null
          current_best_price: number
          discount_pct: number
          label: Database["public"]["Enums"]["deal_label"]
          product_id: string
          updated_at?: string
        }
        Update: {
          avg_30d?: number
          best_vendor_id?: string | null
          current_best_price?: number
          discount_pct?: number
          label?: Database["public"]["Enums"]["deal_label"]
          product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_scores_best_vendor_id_fkey"
            columns: ["best_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_scores_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      districts: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      notifications_queue: {
        Row: {
          attempts: number
          body: string
          channel: string
          created_at: string
          id: string
          last_error: string | null
          link_url: string | null
          recipient: string
          sent_at: string | null
          source: string
          source_id: string | null
          status: string
          subject: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body: string
          channel: string
          created_at?: string
          id?: string
          last_error?: string | null
          link_url?: string | null
          recipient: string
          sent_at?: string | null
          source: string
          source_id?: string | null
          status?: string
          subject?: string | null
          user_id: string
        }
        Update: {
          attempts?: number
          body?: string
          channel?: string
          created_at?: string
          id?: string
          last_error?: string | null
          link_url?: string | null
          recipient?: string
          sent_at?: string | null
          source?: string
          source_id?: string | null
          status?: string
          subject?: string | null
          user_id?: string
        }
        Relationships: []
      }
      price_alerts: {
        Row: {
          active: boolean
          created_at: string
          id: string
          last_notified_at: string | null
          product_id: string
          target_price_ghs: number
          user_id: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          last_notified_at?: string | null
          product_id: string
          target_price_ghs: number
          user_id: string
          variant_id?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          last_notified_at?: string | null
          product_id?: string
          target_price_ghs?: number
          user_id?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "price_alerts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_alerts_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
        ]
      }
      price_history: {
        Row: {
          id: string
          price_ghs: number
          product_id: string
          recorded_at: string
          variant_id: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          price_ghs: number
          product_id: string
          recorded_at?: string
          variant_id?: string | null
          vendor_id: string
        }
        Update: {
          id?: string
          price_ghs?: number
          product_id?: string
          recorded_at?: string
          variant_id?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_history_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_history_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_history_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      prices: {
        Row: {
          id: string
          in_stock: boolean
          last_updated: string
          price_ghs: number
          product_id: string
          product_url: string
          variant_id: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          in_stock?: boolean
          last_updated?: string
          price_ghs: number
          product_id: string
          product_url: string
          variant_id?: string | null
          vendor_id: string
        }
        Update: {
          id?: string
          in_stock?: boolean
          last_updated?: string
          price_ghs?: number
          product_id?: string
          product_url?: string
          variant_id?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prices_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prices_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          attribute_axes: NonNullable<Json>
          brand: string
          categories: string[]
          category: string
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          name: string
          slug: string
          specs: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          attribute_axes?: NonNullable<Json>
          brand: string
          categories?: string[]
          category: string
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          name: string
          slug: string
          specs?: NonNullable<Json>
        }
        Update: {
          attribute_axes?: NonNullable<Json>
          brand?: string
          categories?: string[]
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          name?: string
          slug?: string
          specs?: NonNullable<Json>
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          whatsapp_number: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
          whatsapp_number?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          whatsapp_number?: string | null
        }
        Relationships: []
      }
      regions: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      saved_searches: {
        Row: {
          active: boolean
          attributes: NonNullable<Json>
          category: string | null
          created_at: string
          id: string
          label: string | null
          last_notified_at: string | null
          max_price_ghs: number | null
          notify_email: boolean
          notify_whatsapp: boolean
          query: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          attributes?: NonNullable<Json>
          category?: string | null
          created_at?: string
          id?: string
          label?: string | null
          last_notified_at?: string | null
          max_price_ghs?: number | null
          notify_email?: boolean
          notify_whatsapp?: boolean
          query: string
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          attributes?: NonNullable<Json>
          category?: string | null
          created_at?: string
          id?: string
          label?: string | null
          last_notified_at?: string | null
          max_price_ghs?: number | null
          notify_email?: boolean
          notify_whatsapp?: boolean
          query?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      scrape_runs: {
        Row: {
          applied: boolean
          engine_used: string | null
          error: string | null
          finished_at: string | null
          id: string
          new_in_stock: boolean | null
          new_price_ghs: number | null
          new_product_url: string | null
          old_in_stock: boolean | null
          old_price_ghs: number | null
          old_product_url: string | null
          product_id: string
          raw_excerpt: string | null
          started_at: string
          status: Database["public"]["Enums"]["scrape_status"]
          target_id: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          applied?: boolean
          engine_used?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          new_in_stock?: boolean | null
          new_price_ghs?: number | null
          new_product_url?: string | null
          old_in_stock?: boolean | null
          old_price_ghs?: number | null
          old_product_url?: string | null
          product_id: string
          raw_excerpt?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["scrape_status"]
          target_id: string
          vendor_id: string
        }
        Update: {
          applied?: boolean
          engine_used?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          new_in_stock?: boolean | null
          new_price_ghs?: number | null
          new_product_url?: string | null
          old_in_stock?: boolean | null
          old_price_ghs?: number | null
          old_product_url?: string | null
          product_id?: string
          raw_excerpt?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["scrape_status"]
          target_id?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scrape_runs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scrape_runs_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "scrape_targets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scrape_runs_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      scrape_targets: {
        Row: {
          consecutive_failures: number
          created_at: string
          enabled: boolean
          engine: string
          id: string
          last_price_ghs: number | null
          last_scraped_at: string | null
          last_status: Database["public"]["Enums"]["scrape_status"] | null
          price_selector: string | null
          product_id: string
          product_url: string
          stock_selector: string | null
          updated_at: string
          variant_id: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          consecutive_failures?: number
          created_at?: string
          enabled?: boolean
          engine?: string
          id?: string
          last_price_ghs?: number | null
          last_scraped_at?: string | null
          last_status?: Database["public"]["Enums"]["scrape_status"] | null
          price_selector?: string | null
          product_id: string
          product_url: string
          stock_selector?: string | null
          updated_at?: string
          variant_id?: string | null
          vendor_id: string
        }
        Update: {
          consecutive_failures?: number
          created_at?: string
          enabled?: boolean
          engine?: string
          id?: string
          last_price_ghs?: number | null
          last_scraped_at?: string | null
          last_status?: Database["public"]["Enums"]["scrape_status"] | null
          price_selector?: string | null
          product_id?: string
          product_url?: string
          stock_selector?: string | null
          updated_at?: string
          variant_id?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scrape_targets_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scrape_targets_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scrape_targets_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      variants: {
        Row: {
          attributes: NonNullable<Json>
          created_at: string
          id: string
          image_url: string | null
          is_default: boolean
          product_id: string
          sku: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attributes?: NonNullable<Json>
          created_at?: string
          id?: string
          image_url?: string | null
          is_default?: boolean
          product_id: string
          sku: string
          updated_at?: string
        }
        Update: {
          attributes?: NonNullable<Json>
          created_at?: string
          id?: string
          image_url?: string | null
          is_default?: boolean
          product_id?: string
          sku?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_claim_requests: {
        Row: {
          created_at: string
          id: string
          proof_note: string
          requester_id: string
          review_note: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          proof_note?: string
          requester_id: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          proof_note?: string
          requester_id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_claim_requests_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_memberships: {
        Row: {
          created_at: string
          id: string
          role: string
          status: string
          user_id: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: string
          status?: string
          user_id: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          status?: string
          user_id?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_memberships_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_product_requests: {
        Row: {
          created_at: string
          details: string
          id: string
          product_name: string
          reference_url: string | null
          requester_id: string
          review_note: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string
          id?: string
          product_name: string
          reference_url?: string | null
          requester_id: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          details?: string
          id?: string
          product_name?: string
          reference_url?: string | null
          requester_id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_product_requests_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          affiliate_tag: string | null
          created_at: string
          district: string | null
          email: string | null
          id: string
          landmark: string | null
          location: string
          logo_url: string | null
          map_url: string | null
          name: string
          phone: string | null
          region: string | null
          slug: string
          trust_score: number
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          affiliate_tag?: string | null
          created_at?: string
          district?: string | null
          email?: string | null
          id?: string
          landmark?: string | null
          location: string
          logo_url?: string | null
          map_url?: string | null
          name: string
          phone?: string | null
          region?: string | null
          slug: string
          trust_score?: number
          website_url?: string | null
        }
        Update: {
          affiliate_tag?: string | null
          created_at?: string
          district?: string | null
          email?: string | null
          id?: string
          landmark?: string | null
          location?: string
          logo_url?: string | null
          map_url?: string | null
          name?: string
          phone?: string | null
          region?: string | null
          slug?: string
          trust_score?: number
          website_url?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      public_site_settings: {
        Row: {
          featured_categories: Json | null
          footer_links: Json | null
          site_tagline: string | null
          trending_count: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          featured_categories?: Json | null
          footer_links?: Json | null
          site_tagline?: string | null
          trending_count?: number | null
          updated_at?: string | null
        }
        Update: {
          featured_categories?: Json | null
          footer_links?: Json | null
          site_tagline?: string | null
          trending_count?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      admin_dashboard_alerts: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_list_users: {
        Args: { email_query: string; page_limit: number; page_offset: number }
        Returns: Json
      }
      get_public_site_settings: {
        Args: Record<PropertyKey, never>
        Returns: {
          featured_categories: Json
          footer_links: Json
          site_tagline: string
          trending_count: number
          updated_at: string
        }[]
      }
      get_recompute_bearer: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      recompute_deal_scores: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      schedule_scrape_cron: {
        Args: { _bearer: string; _schedule?: string; _url: string }
        Returns: string
      }
      scrape_cron_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          jobname: string
          schedule: string
        }[]
      }
      search_products: {
        Args: {
          brand_filter?: string
          category_filter?: string
          q: string
          result_limit?: number
        }
        Returns: {
          id: string
          score: number
        }[]
      }
      unschedule_scrape_cron: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      vendor_create_profile: {
        Args: {
          p_district: string
          p_email: string
          p_landmark: string
          p_location: string
          p_logo_url: string
          p_map_url: string
          p_name: string
          p_phone: string
          p_region: string
          p_website_url: string
        }
        Returns: string
      }
      vendor_request_product: {
        Args: {
          p_details?: string
          p_product_name: string
          p_reference_url?: string
          p_vendor_id: string
        }
        Returns: string
      }
      vendor_require_identity: {
        Args: { p_confirmed?: boolean }
        Returns: string
      }
      vendor_review_claim: {
        Args: { p_approve: boolean; p_note?: string; p_request_id: string }
        Returns: undefined
      }
      vendor_review_product: {
        Args: { p_approve: boolean; p_note?: string; p_request_id: string }
        Returns: undefined
      }
      vendor_save_offer: {
        Args: {
          p_id?: string
          p_in_stock: boolean
          p_price: number
          p_product_id: string
          p_url: string
          p_variant_id: string
          p_vendor_id: string
        }
        Returns: string
      }
      vendor_submit_claim: {
        Args: { p_proof_note?: string; p_vendor_id: string }
        Returns: {
          created_at: string
          id: string
          proof_note: string
          requester_id: string
          review_note: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
          vendor_id: string
        }
        SetofOptions: {
          from: "*"
          to: "vendor_claim_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      vendor_update_profile: {
        Args: {
          p_district: string
          p_email: string
          p_landmark: string
          p_location: string
          p_logo_url: string
          p_map_url: string
          p_name: string
          p_phone: string
          p_region: string
          p_vendor_id: string
          p_website_url: string
        }
        Returns: undefined
      }
      vendor_validate_profile: {
        Args: {
          p_email: string
          p_location: string
          p_logo_url: string
          p_map_url: string
          p_name: string
          p_phone: string
          p_website_url: string
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "user"
      deal_label: "great_deal" | "fair" | "overpriced"
      scrape_status: "success" | "failed" | "skipped" | "needs_review"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
      deal_label: ["great_deal", "fair", "overpriced"],
      scrape_status: ["success", "failed", "skipped", "needs_review"],
    },
  },
} as const
