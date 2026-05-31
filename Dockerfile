FROM node:20-alpine

# Set working directory
WORKDIR /app

# Copy package.json and install dependencies
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Copy the rest of the application code
COPY . .

# Set environment variables
ENV NODE_ENV=production

# The MCP server uses stdio by default, so we don't expose ports
# Define the entrypoint
ENTRYPOINT ["node", "mcp-server/index.js"]
