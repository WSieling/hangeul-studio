using KoreanLearning.Api.Data;
using KoreanLearning.Api.Endpoints;
using KoreanLearning.Api.Translation;
using Microsoft.Data.Sqlite;

var builder = WebApplication.CreateBuilder(args);

var configuredDataPath = builder.Configuration["Sqlite:DataPath"]
    ?? throw new InvalidOperationException("Sqlite:DataPath must be configured.");
var dataPath = Path.GetFullPath(configuredDataPath, builder.Environment.ContentRootPath);
var dataDirectory = Path.GetDirectoryName(dataPath);
if (!string.IsNullOrEmpty(dataDirectory))
{
    Directory.CreateDirectory(dataDirectory);
}

var sqliteOptions = new SqliteOptions
{
    ConnectionString = new SqliteConnectionStringBuilder
    {
        DataSource = dataPath,
        Pooling = builder.Configuration.GetValue("Sqlite:Pooling", true)
    }.ToString()
};

builder.Services.AddSingleton(sqliteOptions);
builder.Services.AddSingleton<ISqliteConnectionFactory, SqliteConnectionFactory>();
builder.Services.AddSingleton<IDatabaseInitializer, SqliteSchemaInitializer>();
builder.Services.AddScoped<IEntryRepository, SqliteEntryRepository>();
builder.Services.Configure<AzureTranslatorOptions>(
    builder.Configuration.GetSection(AzureTranslatorOptions.SectionName));
builder.Services.Configure<AzureSpeechOptions>(options =>
{
    options.Key = builder.Configuration["AZURE_SPEECH_KEY"];
    options.Region = builder.Configuration["AZURE_SPEECH_REGION"];
    options.TimeoutSeconds = builder.Configuration.GetValue(
        "AzureTranslator:TimeoutSeconds",
        10);
});
builder.Services.AddHttpClient(AzureTranslationService.HttpClientName, client =>
    client.Timeout = Timeout.InfiniteTimeSpan);
builder.Services.AddHttpClient(SpeechTokenEndpoints.HttpClientName, client =>
    client.Timeout = Timeout.InfiniteTimeSpan);
builder.Services.AddScoped<ITranslationService, AzureTranslationService>();
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);

const string frontendCorsPolicy = "LocalFrontend";
if (builder.Environment.IsDevelopment())
{
    var frontendOrigin = builder.Configuration["Cors:FrontendOrigin"]
        ?? throw new InvalidOperationException("Cors:FrontendOrigin must be configured in development.");
    builder.Services.AddCors(options =>
        options.AddPolicy(frontendCorsPolicy, policy =>
            policy.WithOrigins(frontendOrigin)
                .AllowAnyHeader()
                .AllowAnyMethod()));
}

var app = builder.Build();

await app.Services.GetRequiredService<IDatabaseInitializer>().InitializeAsync();

app.Use(async (context, next) =>
{
    try
    {
        await next(context);
    }
    catch (BadHttpRequestException)
    {
        context.Response.StatusCode = StatusCodes.Status400BadRequest;
        await context.Response.WriteAsJsonAsync(
            new ApiError("The request body is invalid."),
            context.RequestAborted);
    }
});

if (app.Environment.IsDevelopment())
{
    app.UseCors(frontendCorsPolicy);
}

app.UseDefaultFiles();
app.UseStaticFiles();

app.MapVocabularyEndpoints();
app.MapTranslationEndpoints();
app.MapSpeechTokenEndpoints();
app.MapFallbackToFile("index.html");

app.Run();

public partial class Program;
