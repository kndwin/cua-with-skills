import {
  SYMBOLS,
  ensureInterfaceType,
  weave,
  weaverContext,
  deepMerge,
  LoomObjectType,
  type WeaverConfig,
} from "@gqloom/core";
import {
  GraphQLBoolean,
  GraphQLEnumType,
  type GraphQLEnumTypeConfig,
  type GraphQLEnumValueConfig,
  type GraphQLEnumValueConfigMap,
  GraphQLFloat,
  GraphQLID,
  GraphQLInt,
  type GraphQLInterfaceType,
  GraphQLList,
  GraphQLNonNull,
  GraphQLObjectType,
  type GraphQLObjectTypeConfig,
  type GraphQLObjectTypeExtensions,
  type GraphQLOutputType,
  type GraphQLFieldConfig,
  GraphQLString,
  GraphQLUnionType,
  type GraphQLUnionTypeConfig,
  type GraphQLTypeResolver,
  isInterfaceType,
  isNonNullType,
  isObjectType,
} from "graphql";
import * as S from "@effect/schema/Schema";
import * as AST from "@effect/schema/AST";

// ============= Types =============

export interface ObjectConfig
  extends Omit<
      GraphQLObjectTypeConfig<any, any>,
      "fields" | "name" | "interfaces"
    >,
    Partial<Pick<GraphQLObjectTypeConfig<any, any>, "fields" | "name">> {
  interfaces?: (S.Schema<any, any> | GraphQLInterfaceType)[];
  [k: string]: unknown;
}

export interface FieldConfig
  extends Partial<Omit<GraphQLFieldConfig<any, any>, "type">> {
  type?: GraphQLOutputType | undefined | null | typeof SYMBOLS.FIELD_HIDDEN;
  [k: string]: unknown;
}

export interface EnumConfig<TKey = string>
  extends Partial<GraphQLEnumTypeConfig> {
  valuesConfig?: TKey extends string
    ? Partial<Record<TKey, GraphQLEnumValueConfig>>
    : Partial<Record<string, GraphQLEnumValueConfig>>;
  [k: string]: unknown;
}

export interface UnionConfig
  extends Omit<GraphQLUnionTypeConfig<any, any>, "types">,
    Partial<Pick<GraphQLUnionTypeConfig<any, any>, "types">> {
  [k: string]: unknown;
}

export interface EffectSchemaWeaverConfigOptions {
  presetGraphQLType?: (
    schema: S.Schema<any, any>,
  ) => GraphQLOutputType | undefined;
}

export interface EffectSchemaWeaverConfig
  extends WeaverConfig,
    EffectSchemaWeaverConfigOptions {
  [SYMBOLS.WEAVER_CONFIG]: "gqloom.effect-schema";
}

// ============= Metadata Registry =============

const metadataRegistry = new WeakMap<S.Schema<any, any>, any>();

/**
 * A registry to configure GraphQL object types.
 */
export const asObjectType = {
  get: (schema: S.Schema<any, any>): ObjectConfig | undefined => {
    return metadataRegistry.get(schema)?.objectConfig;
  },
  set: (schema: S.Schema<any, any>, config: ObjectConfig) => {
    const existing = metadataRegistry.get(schema) || {};
    metadataRegistry.set(schema, { ...existing, objectConfig: config });
    return schema;
  },
};

/**
 * A registry to configure GraphQL fields.
 */
export const asField = {
  get: (schema: S.Schema<any, any>): FieldConfig | undefined => {
    return metadataRegistry.get(schema)?.fieldConfig;
  },
  set: (schema: S.Schema<any, any>, config: FieldConfig) => {
    const existing = metadataRegistry.get(schema) || {};
    metadataRegistry.set(schema, { ...existing, fieldConfig: config });
    return schema;
  },
};

/**
 * A registry to configure GraphQL enum types.
 */
export const asEnumType = {
  get: (schema: S.Schema<any, any>): EnumConfig | undefined => {
    return metadataRegistry.get(schema)?.enumConfig;
  },
  set: (schema: S.Schema<any, any>, config: EnumConfig) => {
    const existing = metadataRegistry.get(schema) || {};
    metadataRegistry.set(schema, { ...existing, enumConfig: config });
    return schema;
  },
};

/**
 * A registry to configure GraphQL union types.
 */
export const asUnionType = {
  get: (schema: S.Schema<any, any>): UnionConfig | undefined => {
    return metadataRegistry.get(schema)?.unionConfig;
  },
  set: (schema: S.Schema<any, any>, config: UnionConfig) => {
    const existing = metadataRegistry.get(schema) || {};
    metadataRegistry.set(schema, { ...existing, unionConfig: config });
    return schema;
  },
};

// ============= Utils =============

function getDescription(schema: S.Schema<any, any>): string | undefined {
  const annotations = schema.ast.annotations;
  if (
    annotations &&
    typeof annotations[AST.DescriptionAnnotationId] === "string"
  ) {
    return annotations[AST.DescriptionAnnotationId];
  }
  return undefined;
}

function getObjectConfig(
  schema: S.Schema<any, any>,
): Partial<GraphQLObjectTypeConfig<any, any>> {
  const objectConfig = asObjectType.get(schema) as ObjectConfig | undefined;
  const interfaces = objectConfig?.interfaces?.map((item) =>
    isInterfaceType(item) ? item : EffectSchemaWeaver.ensureInterfaceType(item),
  );

  const name = (() => {
    // Check for __typename field
    if (AST.isTypeLiteral(schema.ast)) {
      const typenameField = schema.ast.propertySignatures.find(
        (ps) => ps.name === "__typename",
      );
      if (typenameField && AST.isLiteral(typenameField.type)) {
        return String(typenameField.type.literal);
      }
    }
    return (
      weaverContext.names.get(schema) ||
      (schema.ast.annotations?.[AST.TitleAnnotationId] as string | undefined)
    );
  })();

  return {
    name,
    description: getDescription(schema),
    ...objectConfig,
    interfaces,
    extensions: deepMerge(
      objectConfig?.extensions,
    ) as GraphQLObjectTypeExtensions,
  };
}

function getEnumConfig(schema: S.Schema<any, any>): EnumConfig {
  const enumConfig = asEnumType.get(schema) as EnumConfig | undefined;

  return {
    name:
      weaverContext.names.get(schema) ||
      (schema.ast.annotations?.[AST.TitleAnnotationId] as string | undefined),
    description: getDescription(schema),
    ...enumConfig,
    extensions: deepMerge(enumConfig?.extensions),
  };
}

function getUnionConfig(
  schema: S.Schema<any, any>,
): Partial<GraphQLUnionTypeConfig<any, any>> {
  const unionConfig = asUnionType.get(schema) as UnionConfig | undefined;
  return {
    name:
      weaverContext.names.get(schema) ||
      (schema.ast.annotations?.[AST.TitleAnnotationId] as string | undefined),
    ...unionConfig,
    description: getDescription(schema),
    extensions: deepMerge(unionConfig?.extensions),
  };
}

function getFieldConfig(schema: S.Schema<any, any>): FieldConfig {
  const config = asField.get(schema) as FieldConfig | undefined;
  return {
    description: getDescription(schema),
    ...config,
  };
}

function resolveTypeByDiscriminatedUnion(
  discriminator: string | symbol,
  mapping: Map<any, S.Schema<any, any>>,
): GraphQLTypeResolver<any, any> {
  return (data) => {
    const discriminatorValue = data?.[String(discriminator)];
    const schema = mapping.get(discriminatorValue);
    if (schema) {
      return getObjectConfig(schema).name;
    }
    throw new Error(
      `Could not resolve type for discriminator value: ${discriminatorValue}`,
    );
  };
}

// Custom annotation IDs
const IntAnnotationId = Symbol.for("@effect/schema/annotation/Int");
const GraphQLIDAnnotationId = Symbol.for("@effect/schema/annotation/GraphQLID");

// ============= Main Weaver Class =============

export class EffectSchemaWeaver {
  public static vendor = "effect-schema";

  /**
   * get GraphQL Silk from Effect Schema
   * @param schema Effect Schema
   * @returns GraphQL Silk Like Effect Schema
   */
  public static unravel<TSchema extends S.Schema<any, any>>(
    schema: TSchema,
  ): TSchema {
    const config = weaverContext.value?.getConfig<EffectSchemaWeaverConfig>(
      "gqloom.effect-schema",
    );
    return Object.assign(schema, {
      [SYMBOLS.GET_GRAPHQL_TYPE]: config
        ? function (this: S.Schema<any, any>) {
            return weaverContext.useConfig(config, () =>
              EffectSchemaWeaver.getGraphQLTypeBySelf.call(this),
            );
          }
        : EffectSchemaWeaver.getGraphQLTypeBySelf,
    });
  }

  /**
   * Weave a GraphQL Schema from resolvers with Effect schema
   * @param inputs Resolvers, Global Middlewares, WeaverConfigs Or SchemaWeaver
   * @returns GraphQL Schema
   */
  public static weave(...inputs: Parameters<typeof weave>) {
    return weave(EffectSchemaWeaver, ...inputs);
  }

  protected static toNullableGraphQLType(
    schema: S.Schema<any, any>,
    isOptional = false,
  ): GraphQLOutputType {
    const gqlType = EffectSchemaWeaver.toMemoriedGraphQLType(schema);

    // If it's optional or already nullable, return as is
    if (isOptional || isNonNullType(gqlType)) {
      return gqlType;
    }

    return new GraphQLNonNull(gqlType);
  }

  protected static toMemoriedGraphQLType(
    schema: S.Schema<any, any>,
  ): GraphQLOutputType {
    const existing = weaverContext.getGraphQLType(schema);
    if (existing) return existing;
    const gqlType = EffectSchemaWeaver.toGraphQLType(schema);
    return weaverContext.memoGraphQLType(schema, gqlType);
  }

  protected static toGraphQLType(
    schema: S.Schema<any, any>,
  ): GraphQLOutputType {
    const customType = (asField.get(schema) as FieldConfig | undefined)?.type;
    if (customType) return customType;

    const preset = weaverContext.getConfig<EffectSchemaWeaverConfig>(
      "gqloom.effect-schema",
    );
    const presetType = preset?.presetGraphQLType?.(schema);
    if (presetType) return presetType;

    const ast = schema.ast;

    // Handle transformations (get the 'to' type)
    if (AST.isTransformation(ast)) {
      return EffectSchemaWeaver.toMemoriedGraphQLType(S.make(ast.to));
    }

    // Handle refinements
    if (AST.isRefinement(ast)) {
      return EffectSchemaWeaver.toMemoriedGraphQLType(S.make(ast.from));
    }

    // Handle arrays (TupleType with rest element)
    if (AST.isTupleType(ast)) {
      // Check for array-like tuple (single rest element)
      if (ast.rest.length === 1 && ast.elements.length === 0) {
        const restElement = ast.rest[0];
        if (restElement) {
          return new GraphQLList(
            EffectSchemaWeaver.toNullableGraphQLType(S.make(restElement.type)),
          );
        }
      }
      // Regular tuple - treat as array of first element type if exists
      if (ast.elements.length > 0) {
        const firstElement = ast.elements[0];
        if (firstElement) {
          return new GraphQLList(
            EffectSchemaWeaver.toNullableGraphQLType(S.make(firstElement.type)),
          );
        }
      }
    }

    // Handle literals
    if (AST.isLiteral(ast)) {
      switch (typeof ast.literal) {
        case "boolean":
          return GraphQLBoolean;
        case "number":
          return GraphQLFloat;
        case "string":
          return GraphQLString;
        default:
          return GraphQLString;
      }
    }

    // Handle primitives
    if (AST.isStringKeyword(ast)) {
      // Check for ID annotation
      if (
        ast.annotations?.[GraphQLIDAnnotationId] === true ||
        ast.annotations?.[AST.IdentifierAnnotationId] === true
      ) {
        return GraphQLID;
      }
      return GraphQLString;
    }

    if (AST.isNumberKeyword(ast)) {
      // Check for int annotation
      if (ast.annotations?.[IntAnnotationId] === true) {
        return GraphQLInt;
      }
      return GraphQLFloat;
    }

    if (AST.isBooleanKeyword(ast)) {
      return GraphQLBoolean;
    }

    // Handle objects (TypeLiteral)
    if (AST.isTypeLiteral(ast)) {
      const { name = LoomObjectType.AUTO_ALIASING, ...objectConfig } =
        getObjectConfig(schema);

      return new GraphQLObjectType({
        name,
        fields: () => {
          const fields: any = {};

          for (const prop of ast.propertySignatures) {
            const key = String(prop.name);
            if (key.startsWith("__")) continue;

            const fieldSchema = S.make(prop.type);
            const { type, ...fieldConfig } = getFieldConfig(fieldSchema);

            if (type === null || type === SYMBOLS.FIELD_HIDDEN) continue;

            const fieldType =
              type ??
              EffectSchemaWeaver.toNullableGraphQLType(
                fieldSchema,
                prop.isOptional,
              );
            fields[key] = {
              type: fieldType,
              ...fieldConfig,
            };
          }

          return fields;
        },
        ...objectConfig,
      });
    }

    // Handle enums
    if (AST.isEnums(ast)) {
      const { name, valuesConfig, ...enumConfig } = getEnumConfig(schema);

      const values: GraphQLEnumValueConfigMap = {};

      for (const [key, value] of ast.enums) {
        values[String(key)] = { value, ...valuesConfig?.[String(key)] };
      }

      if (!name)
        throw new Error(
          `Enum (${Object.keys(values).join(", ")}) must have a name`,
        );

      return new GraphQLEnumType({
        name,
        values,
        ...enumConfig,
      });
    }

    // Handle unions
    if (AST.isUnion(ast)) {
      const { name, ...unionConfig } = getUnionConfig(schema);

      const types = ast.types.map((t) => {
        const gqlType = EffectSchemaWeaver.toMemoriedGraphQLType(S.make(t));
        if (isObjectType(gqlType)) return gqlType;
        throw new Error(
          `Union types ${name ?? "(unnamed)"} can only contain objects, but got ${gqlType}`,
        );
      });

      if (!name)
        throw new Error(
          `Union (${types.map((t) => t.name).join(", ")}) must have a name`,
        );

      // Check for discriminated union
      let resolveType: GraphQLTypeResolver<any, any> | undefined;

      // Try to find discriminator from type literals
      const discriminatorKey = findCommonDiscriminator(ast.types);
      if (discriminatorKey) {
        const mapping = new Map<any, S.Schema<any, any>>();

        for (const type of ast.types) {
          if (AST.isTypeLiteral(type)) {
            const discField = type.propertySignatures.find(
              (ps) => String(ps.name) === String(discriminatorKey),
            );
            if (discField && AST.isLiteral(discField.type)) {
              mapping.set(discField.type.literal, S.make(type));
            }
          }
        }

        if (mapping.size > 0) {
          resolveType = resolveTypeByDiscriminatedUnion(
            discriminatorKey,
            mapping,
          );
        }
      }

      return new GraphQLUnionType({
        types,
        name,
        resolveType,
        ...unionConfig,
      });
    }

    // Handle suspend (lazy schemas)
    if (AST.isSuspend(ast)) {
      const suspendedAst = ast.f();
      if (suspendedAst) {
        return EffectSchemaWeaver.toMemoriedGraphQLType(S.make(suspendedAst));
      }
    }

    throw new Error(`Effect Schema type ${ast._tag} is not supported`);
  }

  public static ensureInterfaceType(
    item: GraphQLInterfaceType | S.Schema<any, any>,
  ): GraphQLInterfaceType {
    if (isInterfaceType(item)) return item;
    const gqlType = EffectSchemaWeaver.toMemoriedGraphQLType(item);
    return ensureInterfaceType(gqlType);
  }

  /**
   * Create an Effect Schema weaver config object
   * @param config Effect Schema weaver config options
   * @returns an Effect Schema weaver config object
   */
  public static config = function (
    config: EffectSchemaWeaverConfigOptions,
  ): EffectSchemaWeaverConfig {
    return {
      ...config,
      [SYMBOLS.WEAVER_CONFIG]: "gqloom.effect-schema",
    };
  };

  /**
   * Use an Effect Schema weaver config
   * @param config Effect Schema weaver config options
   * @returns a new Effect Schema to silk function
   */
  public static useConfig = function (
    config: EffectSchemaWeaverConfigOptions,
  ): typeof EffectSchemaWeaver.unravel {
    return (schema) =>
      weaverContext.useConfig(
        {
          ...config,
          [SYMBOLS.WEAVER_CONFIG]: "gqloom.effect-schema",
        } as EffectSchemaWeaverConfig,
        () => EffectSchemaWeaver.unravel(schema),
      );
  };

  public static getGraphQLType(schema: S.Schema<any, any>): GraphQLOutputType {
    return EffectSchemaWeaver.toNullableGraphQLType(schema);
  }

  protected static getGraphQLTypeBySelf(
    this: S.Schema<any, any>,
  ): GraphQLOutputType {
    return EffectSchemaWeaver.toNullableGraphQLType(this);
  }
}

// Helper function to find common discriminator in union types
function findCommonDiscriminator(
  types: readonly AST.AST[],
): string | symbol | undefined {
  const typeLiterals = types.filter(AST.isTypeLiteral);
  if (typeLiterals.length === 0) return undefined;

  // Find a property that exists in all type literals with different literal values
  const firstType = typeLiterals[0];
  if (!firstType) return undefined;

  for (const prop of firstType.propertySignatures) {
    const propName = prop.name;
    let allHaveProp = true;
    const literalValues = new Set();

    for (const type of typeLiterals) {
      const matchingProp = type.propertySignatures.find(
        (ps) => String(ps.name) === String(propName),
      );

      if (!matchingProp || !AST.isLiteral(matchingProp.type)) {
        allHaveProp = false;
        break;
      }

      literalValues.add(matchingProp.type.literal);
    }

    // If all types have this property with different literal values, it's a discriminator
    if (allHaveProp && literalValues.size === typeLiterals.length) {
      return propName;
    }
  }

  return undefined;
}

export * from "@gqloom/core";
