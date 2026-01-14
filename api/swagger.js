// api/swagger.js
import swaggerAutogen from "swagger-autogen";
import fs from 'fs';

const doc = {
  openapi: "3.0.0",
  info: {
    version: "1.0.0",
    title: "Alpha-Hub API",
    description: "Alpha Hub backend functionality will be accessed via this API",
    contact: {
      name: "API Support",
      email: "support@alphahub.com",
    },
  },
  servers: [
    { url: "http://localhost:5000", description: "Local Development server" }, // Changed to 5000
    { url: "http://20.252.102.133:5000", description: "AKS Dev server" },
    { url: "http://20.115.168.32:5000", description: "AKS QA server" },
    { url: "http://20.115.168.120:5000", description: "AKS Staging server" },
  ],
  tags: [
    { name: "Allocator", description: "Operations related to Allocator" },
    { name: "Auth", description: "Operations related to Authentication" },
    { name: "Profile", description: "Operations related to Profile" },
    { name: "User", description: "Operations related to User management" },
    { name: "Home", description: "Operations related to Home" },
    { name: "Messaging", description: "Operations related to Messaging (Sendbird)" },
    { name: "Issuer", description: "Operations related to Issuers and capital raising" },
    { name: "Allocator", description: "Operations related to Allocators and investments" },
    { name: "Deals", description: "Operations related to Deal management" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "JWT token in Authorization header"
      },
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "token",
        description: "JWT token stored in HTTP-only cookie",
      }
    },
    schemas: {
      User: {
        type: "object",
        properties: {
          id: { type: "string", example: "507f1f77bcf86cd799439011" },
          email: { type: "string", example: "john@example.com" },
          firstName: { type: "string", example: "John" },
          lastName: { type: "string", example: "Doe" },
          name: { type: "string", example: "John Doe" },
          companyName: { type: "string", example: "Tech Startup Inc" },
          phone: { type: "string", example: "+1234567890" },
          role: { type: "string", enum: ["user", "admin"], example: "user" },
          registrationCompleted: { type: "boolean", example: true },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" }
        }
      },
      UserProfile: {
        type: "object",
        properties: {
          userId: { type: "string", example: "507f1f77bcf86cd799439011" },
          role: {
            type: "string",
            enum: ["issuer", "allocator"],
            example: "issuer"
          },
          dealCategories: {
            type: "array",
            items: { type: "string" },
            example: ["venture_capital"]
          },
          registrationStep: { type: "number", example: 5 },
          profileCompletion: { type: "number", example: 75 },
          agreedToTerms: { type: "boolean", example: true },
          agreedToMarketing: { type: "boolean", example: false },
          allocatorCategories: {
            type: "array",
            items: { type: "string" }
          },
          customAllocatorCategory: { type: "string", example: "Custom category" },
          preferredRegions: {
            type: "array",
            items: { type: "string" }
          },
          investmentInstruments: {
            type: "array",
            items: { type: "string" }
          },
          ticketSize: {
            type: "object",
            properties: {
              min: { type: "number", example: 25000 },
              max: { type: "number", example: 100000 }
            }
          },
          companyName: { type: "string", example: "Tech Startup Inc" },
          industry: { type: "string", example: "fintech" },
          customIndustry: { type: "string", example: "Custom industry" },
          dealTypes: {
            type: "array",
            items: { type: "string" }
          },
          regionalFocus: {
            type: "array",
            items: { type: "string" }
          },
          dealStage: { type: "string", example: "series_a" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" }
        }
      },
      UserResponse: {
        type: "object",
        properties: {
          user: { $ref: "#/components/schemas/User" },
          userType: { type: "string", example: "issuer" },
          investmentType: { type: "string", example: "venture_capital" },
          profileCompleted: { type: "boolean", example: true },
          currentStep: { type: "number", example: 5 }
        }
      },
      FullProfileResponse: {
        type: "object",
        properties: {
          hasProfile: { type: "boolean", example: true },
          user: { $ref: "#/components/schemas/User" },
          profile: { $ref: "#/components/schemas/UserProfile" }
        }
      },
      CreateUserRequest: {
        type: "object",
        required: ["email", "password"],
        properties: {
          name: { type: "string", example: "John Doe" },
          firstName: { type: "string", example: "John" },
          lastName: { type: "string", example: "Doe" },
          companyName: { type: "string", example: "Tech Startup Inc" },
          email: { type: "string", example: "john@example.com" },
          password: { type: "string", example: "password123", minLength: 6 },
          phone: { type: "string", example: "+1234567890" },
          role: { type: "string", example: "user" }
        }
      },
      Error: {
        type: "object",
        properties: {
          message: { type: "string" },
          error: { type: "string" },
          stack: { type: "string" }
        }
      }
    }
  },
  security: [{ bearerAuth: [] }]
};

const outputFile = "./docs/swagger.json";
const endpointsFiles = [
  "./routes/homeRoutes.js",
  "./v1/routes/user.js",
  "./routes/allocatorRoutes.js",
  "./routes/profileRoutes.js",
  "./routes/userRoutes.js",
  "./routes/portfolioRoutes.js",
  "./routes/issuerRoutes.js",
  "./routes/allocatorRoutes.js",
  "./routes/sendbirdRoutes.js",
  "./v1/routes/auth.js"
];

// Generate Swagger JSON with auto-fix
swaggerAutogen()(outputFile, endpointsFiles, doc)
  .then(() => {
    console.log("✅ Swagger JSON generated at ./docs/swagger.json");
    
    // Read and fix the generated file
    const swaggerData = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
    
    // Remove swagger field if it exists
    if (swaggerData.swagger) {
      delete swaggerData.swagger;
      console.log("✅ Removed 'swagger' field - using OpenAPI 3.0.0 only");
    }
    
    // Write the fixed file
    fs.writeFileSync(outputFile, JSON.stringify(swaggerData, null, 2));
    console.log("✅ Fixed swagger.json - ready to use!");
  })
  .catch((error) => {
    console.error("❌ Swagger generation failed:", error);
  });