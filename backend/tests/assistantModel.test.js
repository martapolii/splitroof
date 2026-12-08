// Checks what assistantModel.js sends to the language model and how it reads the
// reply (HM17, #230). The SDK is replaced with a fake, so nothing reaches the API.

const mockCreate = jest.fn();
const mockConstructor = jest.fn();

jest.mock("@anthropic-ai/sdk", () => jest.fn().mockImplementation((options) => {
  mockConstructor(options);
  return { messages: { create: (...args) => mockCreate(...args) } };
}));

const { chooseFunction, DEFAULT_MODEL } = require("../src/services/assistantModel");
const { TOOLS } = require("../src/services/assistantService");

describe("assistantModel.chooseFunction", () => {
  const savedModel = process.env.ANTHROPIC_MODEL;
  const savedKey = process.env.ANTHROPIC_API_KEY;

  beforeAll(() => {
    delete process.env.ANTHROPIC_API_KEY;
  });

  afterAll(() => {
    if (savedKey !== undefined) process.env.ANTHROPIC_API_KEY = savedKey;
  });

  beforeEach(() => {
    mockCreate.mockReset();
    delete process.env.ANTHROPIC_MODEL;
  });

  afterEach(() => {
    if (savedModel === undefined) delete process.env.ANTHROPIC_MODEL;
    else process.env.ANTHROPIC_MODEL = savedModel;
  });

  it("loading the file does not make a client, so no key is needed to start the app", () => {
    expect(mockConstructor).not.toHaveBeenCalled();
  });

  it("sends only the question, with strict read-only tools and auto tool choice", async () => {
    mockCreate.mockResolvedValue({
      stop_reason: "tool_use",
      content: [{ type: "tool_use", id: "t1", name: "my_net_balance", input: {} }],
    });

    const call = await chooseFunction("What is my net balance?", TOOLS);

    expect(call).toEqual({ name: "my_net_balance", input: {} });
    const params = mockCreate.mock.calls[0][0];
    expect(params.model).toBe(DEFAULT_MODEL);
    expect(DEFAULT_MODEL).toBe("claude-haiku-5-5");
    expect(params.max_tokens).toBe(1024);
    expect(params.output_config).toEqual({ effort: "low" });
    expect(typeof params.system).toBe("string");
    expect(params.messages).toEqual([{ role: "user", content: "What is my net balance?" }]);
    expect(params.tools).toEqual(TOOLS.map((tool) => ({
      name: tool.name,
      description: tool.description,
      strict: true,
      input_schema: { ...tool.input_schema, additionalProperties: false },
    })));
    const balanceTools = params.tools.filter((tool) => ["my_net_balance", "my_debts", "owed_to_me"].includes(tool.name));
    expect(balanceTools).toHaveLength(3);
    for (const tool of balanceTools) {
      expect(tool.input_schema).toEqual({ type: "object", properties: {}, required: [], additionalProperties: false });
    }
    // tool_choice any/tool is a 400 on this model, and these are not allowed with it either
    for (const key of ["tool_choice", "thinking", "temperature", "top_p", "top_k"]) {
      expect(params).not.toHaveProperty(key);
    }
  });

  it("uses ANTHROPIC_MODEL when it is set", async () => {
    process.env.ANTHROPIC_MODEL = "claude-sonnet-5-5";
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [] });

    await chooseFunction("What is my net balance?", TOOLS);

    expect(mockCreate.mock.calls[0][0].model).toBe("claude-sonnet-5-5");
  });

  it("returns null when the model answers in text without a function", async () => {
    mockCreate.mockResolvedValue({
      stop_reason: "end_turn",
      content: [{ type: "text", text: "Your balance is $1,000,000." }],
    });

    expect(await chooseFunction("Tell me a joke", TOOLS)).toBeNull();
  });

  it("returns null on a refusal", async () => {
    mockCreate.mockResolvedValue({
      stop_reason: "refusal",
      content: [{ type: "tool_use", id: "t1", name: "my_net_balance", input: {} }],
    });

    expect(await chooseFunction("What is my net balance?", TOOLS)).toBeNull();
  });

  it("passes an API error up so the route can answer 503", async () => {
    mockCreate.mockRejectedValue(new Error("Overloaded"));

    await expect(chooseFunction("What is my net balance?", TOOLS)).rejects.toThrow("Overloaded");
  });

  it("makes the client once and reuses it", async () => {
    mockCreate.mockResolvedValue({ stop_reason: "end_turn", content: [] });
    mockConstructor.mockClear();

    // A fresh copy of the file, so this test does not depend on the ones before it
    let freshChooseFunction;
    jest.isolateModules(() => {
      freshChooseFunction = require("../src/services/assistantModel").chooseFunction;
    });
    expect(mockConstructor).not.toHaveBeenCalled();

    await freshChooseFunction("What is my net balance?", TOOLS);
    await freshChooseFunction("What do I owe?", TOOLS);

    expect(mockConstructor).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });
});
