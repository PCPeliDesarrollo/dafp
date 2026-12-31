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
      alqu_cobros_mensuales: {
        Row: {
          anio: number
          aplica_agua_residual: boolean
          aplica_basura_mes: boolean
          created_at: string
          estado_basura_trimestre: Database["public"]["Enums"]["alqu_estado_basura"]
          estado_pago: Database["public"]["Enums"]["alqu_estado_pago"]
          fecha_cobro: string | null
          id: string
          importe_agua: number
          importe_agua_residual_cobrado: number
          importe_alquiler: number
          importe_basura_cobrado: number
          inquilino_id: string
          kw_consumidos: number
          lectura_actual: number
          lectura_anterior: number
          mes: number
          notas: string | null
          precio_kw: number | null
          quien_cobra: string | null
          total_a_cobrar: number
          total_luz: number
          trimestre: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anio: number
          aplica_agua_residual?: boolean
          aplica_basura_mes?: boolean
          created_at?: string
          estado_basura_trimestre?: Database["public"]["Enums"]["alqu_estado_basura"]
          estado_pago?: Database["public"]["Enums"]["alqu_estado_pago"]
          fecha_cobro?: string | null
          id?: string
          importe_agua?: number
          importe_agua_residual_cobrado?: number
          importe_alquiler?: number
          importe_basura_cobrado?: number
          inquilino_id: string
          kw_consumidos?: number
          lectura_actual?: number
          lectura_anterior?: number
          mes: number
          notas?: string | null
          precio_kw?: number | null
          quien_cobra?: string | null
          total_a_cobrar?: number
          total_luz?: number
          trimestre?: never
          updated_at?: string
        }
        Update: {
          anio?: number
          aplica_agua_residual?: boolean
          aplica_basura_mes?: boolean
          created_at?: string
          estado_basura_trimestre?: Database["public"]["Enums"]["alqu_estado_basura"]
          estado_pago?: Database["public"]["Enums"]["alqu_estado_pago"]
          fecha_cobro?: string | null
          id?: string
          importe_agua?: number
          importe_agua_residual_cobrado?: number
          importe_alquiler?: number
          importe_basura_cobrado?: number
          inquilino_id?: string
          kw_consumidos?: number
          lectura_actual?: number
          lectura_anterior?: number
          mes?: number
          notas?: string | null
          precio_kw?: number | null
          quien_cobra?: string | null
          total_a_cobrar?: number
          total_luz?: number
          trimestre?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "alqu_cobros_mensuales_inquilino_id_fkey"
            columns: ["inquilino_id"]
            isOneToOne: false
            referencedRelation: "alqu_inquilinos"
            referencedColumns: ["id"]
          },
        ]
      }
      alqu_facturas_luz: {
        Row: {
          anio: number
          created_at: string
          id: string
          kwh_totales: number
          mes: number
          monto_total: number
          precio_kw: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anio: number
          created_at?: string
          id?: string
          kwh_totales: number
          mes: number
          monto_total: number
          precio_kw?: number | null
          updated_at?: string
        }
        Update: {
          anio?: number
          created_at?: string
          id?: string
          kwh_totales?: number
          mes?: number
          monto_total?: number
          precio_kw?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      alqu_inquilinos: {
        Row: {
          baja_desde: string | null
          cobra_suministros: boolean
          created_at: string
          direccion: string
          frecuencia_basura: Database["public"]["Enums"]["alqu_frecuencia"]
          id: string
          importe_agua_residual: number
          importe_alquiler: number
          importe_basura: number
          importe_fianza: number
          inquilino: string
          iva: number
          minimo_luz: number
          notas: string | null
          paga_fianza: boolean
          precio_kw: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          baja_desde?: string | null
          cobra_suministros?: boolean
          created_at?: string
          direccion?: string
          frecuencia_basura?: Database["public"]["Enums"]["alqu_frecuencia"]
          id?: string
          importe_agua_residual?: number
          importe_alquiler?: number
          importe_basura?: number
          importe_fianza?: number
          inquilino: string
          iva?: number
          minimo_luz?: number
          notas?: string | null
          paga_fianza?: boolean
          precio_kw?: number
          updated_at?: string
        }
        Update: {
          baja_desde?: string | null
          cobra_suministros?: boolean
          created_at?: string
          direccion?: string
          frecuencia_basura?: Database["public"]["Enums"]["alqu_frecuencia"]
          id?: string
          importe_agua_residual?: number
          importe_alquiler?: number
          importe_basura?: number
          importe_fianza?: number
          inquilino?: string
          iva?: number
          minimo_luz?: number
          notas?: string | null
          paga_fianza?: boolean
          precio_kw?: number
          updated_at?: string
        }
        Relationships: []
      }
      aportaciones: {
        Row: {
          concepto: string
          created_at: string
          devuelta: boolean
          empresa: string
          fecha: string
          fecha_devolucion: string | null
          fuente: string
          id: string
          monto: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concepto?: string
          created_at?: string
          devuelta?: boolean
          empresa: string
          fecha?: string
          fecha_devolucion?: string | null
          fuente?: string
          id?: string
          monto?: number
          updated_at?: string
        }
        Update: {
          concepto?: string
          created_at?: string
          devuelta?: boolean
          empresa?: string
          fecha?: string
          fecha_devolucion?: string | null
          fuente?: string
          id?: string
          monto?: number
          updated_at?: string
        }
        Relationships: []
      }
      cierres_mensuales: {
        Row: {
          anio: number
          codigo: string | null
          created_at: string
          empresa: string
          fuente: string
          id: string
          mes: number
          monto: number
          notas: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anio: number
          codigo?: string | null
          created_at?: string
          empresa: string
          fuente: string
          id?: string
          mes: number
          monto?: number
          notas?: string | null
          updated_at?: string
        }
        Update: {
          anio?: number
          codigo?: string | null
          created_at?: string
          empresa?: string
          fuente?: string
          id?: string
          mes?: number
          monto?: number
          notas?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      gastos: {
        Row: {
          categoria: string
          concepto: string
          created_at: string
          fecha: string
          fuente: string
          id: string
          monto: number
          referencia: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          concepto?: string
          created_at?: string
          fecha?: string
          fuente?: string
          id: string
          monto?: number
          referencia?: string | null
          updated_at?: string
        }
        Update: {
          categoria?: string
          concepto?: string
          created_at?: string
          fecha?: string
          fuente?: string
          id?: string
          monto?: number
          referencia?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      gastos_pcp: {
        Row: {
          categoria: string
          concepto: string
          created_at: string
          fecha: string
          fuente: string
          id: string
          monto: number
          referencia: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          concepto?: string
          created_at?: string
          fecha?: string
          fuente?: string
          id: string
          monto?: number
          referencia?: string | null
          updated_at?: string
        }
        Update: {
          categoria?: string
          concepto?: string
          created_at?: string
          fecha?: string
          fuente?: string
          id?: string
          monto?: number
          referencia?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ventas: {
        Row: {
          banco_amount: number | null
          beneficio: number
          canje_amount: number
          cliente: string | null
          created_at: string
          efectivo_amount: number | null
          empleado: string
          entrega: number | null
          fecha: string
          id: string
          metodo_pago: string
          pvd: number | null
          pvp: number | null
          raw_text: string | null
          total_venta: number
          tpv_amount: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          banco_amount?: number | null
          beneficio?: number
          canje_amount?: number
          cliente?: string | null
          created_at?: string
          efectivo_amount?: number | null
          empleado: string
          entrega?: number | null
          fecha: string
          id: string
          metodo_pago?: string
          pvd?: number | null
          pvp?: number | null
          raw_text?: string | null
          total_venta?: number
          tpv_amount?: number | null
          updated_at?: string
        }
        Update: {
          banco_amount?: number | null
          beneficio?: number
          canje_amount?: number
          cliente?: string | null
          created_at?: string
          efectivo_amount?: number | null
          empleado?: string
          entrega?: number | null
          fecha?: string
          id?: string
          metodo_pago?: string
          pvd?: number | null
          pvp?: number | null
          raw_text?: string | null
          total_venta?: number
          tpv_amount?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      ventas_pcp: {
        Row: {
          banco_amount: number | null
          beneficio: number
          canje_amount: number
          cliente: string | null
          created_at: string
          efectivo_amount: number | null
          empleado: string
          entrega: number | null
          fecha: string
          id: string
          metodo_pago: string
          pvd: number | null
          pvp: number | null
          raw_text: string | null
          total_venta: number
          tpv_amount: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          banco_amount?: number | null
          beneficio?: number
          canje_amount?: number
          cliente?: string | null
          created_at?: string
          efectivo_amount?: number | null
          empleado: string
          entrega?: number | null
          fecha: string
          id: string
          metodo_pago?: string
          pvd?: number | null
          pvp?: number | null
          raw_text?: string | null
          total_venta?: number
          tpv_amount?: number | null
          updated_at?: string
        }
        Update: {
          banco_amount?: number | null
          beneficio?: number
          canje_amount?: number
          cliente?: string | null
          created_at?: string
          efectivo_amount?: number | null
          empleado?: string
          entrega?: number | null
          fecha?: string
          id?: string
          metodo_pago?: string
          pvd?: number | null
          pvp?: number | null
          raw_text?: string | null
          total_venta?: number
          tpv_amount?: number | null
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      alqu_estado_basura:
        | "Cobrado este trimestre"
        | "No corresponde pagar"
        | "Pendiente de cobro"
      alqu_estado_pago: "Pendiente" | "Cobrado"
      alqu_frecuencia: "Mensual" | "Trimestral" | "Bimestral"
      app_role: "superuser" | "user"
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
      alqu_estado_basura: [
        "Cobrado este trimestre",
        "No corresponde pagar",
        "Pendiente de cobro",
      ],
      alqu_estado_pago: ["Pendiente", "Cobrado"],
      alqu_frecuencia: ["Mensual", "Trimestral", "Bimestral"],
      app_role: ["superuser", "user"],
    },
  },
} as const
