import fs from "node:fs";
import path from "node:path";

export type HttpMethod =
  | "get"
  | "post"
  | "put"
  | "patch"
  | "delete"
  | "options"
  | "head";

type SchemaObject = Record<string, unknown>;

type OpenApiParameter = {
  name: string;
  in: "path" | "query" | "header" | "cookie";
  description?: string;
  required?: boolean;
  schema?: SchemaObject;
  style?: string;
  explode?: boolean;
  deprecated?: boolean;
};

type OpenApiOperation = {
  operationId?: string;
  description?: string;
  summary?: string;
  tags?: string[];
  parameters?: Array<OpenApiParameter | { $ref: string }>;
  requestBody?: {
    required?: boolean;
    content?: Record<string, { schema?: SchemaObject | { $ref: string } }>;
  };
  security?: Array<Record<string, string[]>>;
};

type OpenApiDocument = {
  info: {
    title: string;
    version: string;
  };
  paths: Record<string, Record<HttpMethod, OpenApiOperation>>;
  components?: {
    schemas?: Record<string, SchemaObject>;
    parameters?: Record<string, OpenApiParameter>;
  };
};

export type OperationDescriptor = {
  method: Uppercase<HttpMethod>;
  path: string;
  operationId: string;
  toolName: string;
  title: string;
  description: string;
  tags: string[];
  docsUrl: string;
  securityScopes: string[];
  inputSchema: Record<string, unknown>;
  parameters: OpenApiParameter[];
  requestBodySchema?: Record<string, unknown>;
  requestBodyRequired: boolean;
};

let cachedSpec: OpenApiDocument | undefined;
let cachedOperations: OperationDescriptor[] | undefined;

export function loadSpec(): OpenApiDocument {
  if (cachedSpec) {
    return cachedSpec;
  }

  const specPath = path.resolve(
    process.cwd(),
    "specs",
    "reddit-ads-openapi.v3.json",
  );
  cachedSpec = JSON.parse(fs.readFileSync(specPath, "utf8")) as OpenApiDocument;
  return cachedSpec;
}

export function getOperations(): OperationDescriptor[] {
  if (cachedOperations) {
    return cachedOperations;
  }

  const spec = loadSpec();
  const operations: OperationDescriptor[] = [];

  for (const [apiPath, pathItem] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(pathItem) as Array<
      [HttpMethod, OpenApiOperation]
    >) {
      const operationId = operation.operationId ?? `${method} ${apiPath}`;
      const parameters = (operation.parameters ?? []).map((parameter) =>
        "$ref" in parameter ? resolveRef(parameter.$ref) : parameter,
      );
      const requestBodySchema = resolveRequestBodySchema(operation.requestBody);
      const docsSlug = encodeURIComponent(operationId).replace(/%20/g, "%20");
      operations.push({
        method: method.toUpperCase() as Uppercase<HttpMethod>,
        path: apiPath,
        operationId,
        toolName: `reddit_ads_${toSnakeCase(operationId)}`,
        title: operation.summary ?? operationId,
        description: buildDescription(operation, apiPath, method),
        tags: operation.tags ?? [],
        docsUrl: `https://ads-api.reddit.com/docs/v3/operations/${docsSlug}`,
        securityScopes: extractScopes(operation),
        inputSchema: buildInputSchema(parameters, requestBodySchema, Boolean(operation.requestBody?.required)),
        parameters,
        requestBodySchema,
        requestBodyRequired: Boolean(operation.requestBody?.required),
      });
    }
  }

  cachedOperations = operations.sort((a, b) =>
    a.toolName.localeCompare(b.toolName),
  );
  return cachedOperations;
}

function resolveRequestBodySchema(
  requestBody: OpenApiOperation["requestBody"] | undefined,
): Record<string, unknown> | undefined {
  const jsonSchema = requestBody?.content?.["application/json"]?.schema;
  if (!jsonSchema) {
    return undefined;
  }

  return sanitizeSchema(resolveSchema(jsonSchema));
}

function buildInputSchema(
  parameters: OpenApiParameter[],
  requestBodySchema: Record<string, unknown> | undefined,
  requestBodyRequired: boolean,
): Record<string, unknown> {
  const pathParameters = parameters.filter((parameter) => parameter.in === "path");
  const queryParameters = parameters.filter((parameter) => parameter.in === "query");

  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  if (pathParameters.length > 0) {
    properties.path = objectSchemaFromParameters(pathParameters);
    required.push("path");
  }

  if (queryParameters.length > 0) {
    properties.query = objectSchemaFromParameters(queryParameters);
    if (queryParameters.some((parameter) => parameter.required)) {
      required.push("query");
    }
  }

  if (requestBodySchema) {
    properties.body = requestBodySchema;
    if (requestBodyRequired) {
      required.push("body");
    }
  }

  properties.pagination = {
    type: "object",
    description:
      "Optional auto-pagination settings. Only applies when the API response includes pagination.next_url.",
    additionalProperties: false,
    properties: {
      auto_follow: {
        type: "boolean",
        description: "Follow pagination.next_url automatically.",
        default: false,
      },
      max_pages: {
        type: "integer",
        description: "Maximum number of pages to fetch when auto_follow is true.",
        minimum: 1,
        maximum: 25,
        default: 5,
      },
    },
  };

  return {
    type: "object",
    additionalProperties: false,
    properties,
    required,
  };
}

function objectSchemaFromParameters(
  parameters: OpenApiParameter[],
): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  for (const parameter of parameters) {
    const schema = sanitizeSchema(resolveSchema(parameter.schema ?? { type: "string" }));
    properties[parameter.name] = {
      ...schema,
      description: buildParameterDescription(parameter),
    };
    if (parameter.required) {
      required.push(parameter.name);
    }
  }

  return {
    type: "object",
    additionalProperties: false,
    properties,
    required,
  };
}

function buildParameterDescription(parameter: OpenApiParameter): string | undefined {
  const parts = [stripHtml(parameter.description)];
  if (parameter.deprecated) {
    parts.push("Deprecated.");
  }
  if (parameter.style && parameter.style !== "form") {
    parts.push(`Serialization style: ${parameter.style}.`);
  }
  if (parameter.explode === false) {
    parts.push("Array values are comma-separated.");
  }
  return parts.filter(Boolean).join(" ");
}

function extractScopes(operation: OpenApiOperation): string[] {
  return (operation.security ?? [])
    .flatMap((entry) => Object.values(entry))
    .flat()
    .filter((value, index, array) => array.indexOf(value) === index);
}

function buildDescription(
  operation: OpenApiOperation,
  apiPath: string,
  method: string,
): string {
  const raw = stripHtml(operation.summary ?? operation.description);
  const parts = [raw, `${method.toUpperCase()} ${apiPath}`].filter(Boolean);
  return parts.join("\n\n");
}

function stripHtml(value: string | undefined): string {
  if (!value) {
    return "";
  }

  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toSnakeCase(value: string): string {
  return value
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase();
}

function resolveRef(ref: string): any {
  const spec = loadSpec();
  if (!ref.startsWith("#/")) {
    throw new Error(`Unsupported external ref: ${ref}`);
  }

  const parts = ref.slice(2).split("/");
  let current: any = spec;
  for (const part of parts) {
    current = current?.[part];
  }

  if (!current) {
    throw new Error(`Unable to resolve ref: ${ref}`);
  }

  return current;
}

function resolveSchema(
  schema: SchemaObject | { $ref: string },
  seen = new Set<string>(),
): SchemaObject {
  if ("$ref" in schema && typeof schema.$ref === "string") {
    if (seen.has(schema.$ref)) {
      return { type: "object", additionalProperties: true };
    }
    seen.add(schema.$ref);
    return resolveSchema(resolveRef(schema.$ref), seen);
  }

  const resolvedEntries = Object.entries(schema).map(([key, value]) => {
    if (Array.isArray(value)) {
      return [
        key,
        value.map((entry) =>
          isRefLike(entry) || isPlainObject(entry)
            ? resolveSchema(entry as SchemaObject | { $ref: string }, new Set(seen))
            : entry,
        ),
      ];
    }

    if (isRefLike(value) || isPlainObject(value)) {
      return [
        key,
        resolveSchema(value as SchemaObject | { $ref: string }, new Set(seen)),
      ];
    }

    return [key, value];
  });

  return Object.fromEntries(resolvedEntries);
}

function sanitizeSchema(schema: SchemaObject): Record<string, unknown> {
  const clone = structuredClone(schema) as Record<string, unknown>;
  delete clone.example;
  delete clone.examples;
  delete clone.readOnly;
  delete clone.writeOnly;
  delete clone.xml;
  delete clone.externalDocs;
  delete clone.discriminator;

  if (clone.properties && isPlainObject(clone.properties)) {
    clone.properties = Object.fromEntries(
      Object.entries(clone.properties).map(([key, value]) => [
        key,
        isPlainObject(value) ? sanitizeSchema(value) : value,
      ]),
    );
  }

  if (Array.isArray(clone.anyOf)) {
    clone.anyOf = clone.anyOf.map((entry) =>
      isPlainObject(entry) ? sanitizeSchema(entry) : entry,
    );
  }

  if (Array.isArray(clone.oneOf)) {
    clone.oneOf = clone.oneOf.map((entry) =>
      isPlainObject(entry) ? sanitizeSchema(entry) : entry,
    );
  }

  if (Array.isArray(clone.allOf)) {
    clone.allOf = clone.allOf.map((entry) =>
      isPlainObject(entry) ? sanitizeSchema(entry) : entry,
    );
  }

  if (isPlainObject(clone.items)) {
    clone.items = sanitizeSchema(clone.items);
  }

  if (isPlainObject(clone.additionalProperties)) {
    clone.additionalProperties = sanitizeSchema(clone.additionalProperties);
  }

  return clone;
}

function isRefLike(value: unknown): value is { $ref: string } {
  return isPlainObject(value) && typeof value.$ref === "string";
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
